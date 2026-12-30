import { SYSTEM_CONFIG } from "@/config/system.config";
import type { AiVmRecommendation } from "@/types";

/**
 * AI Bonus: Turn a plain-English request into a concrete VM size & OS image.
 *
 * 1. If `HF_API_TOKEN` is configured (free card-free Hugging Face account),
 *    calls Hugging Face Router/Inference API to produce the recommendation.
 * 2. Otherwise (or on timeout/failure), runs a transparent deterministic
 *    heuristic parser tuned for ABES college labs and project workloads.
 */
export async function recommendVmFromPrompt(
  prompt: string
): Promise<AiVmRecommendation> {
  const cleanPrompt = prompt.trim();
  const hfToken = process.env.HF_API_TOKEN?.trim();

  if (hfToken) {
    try {
      const hfResult = await callHuggingFaceModel(cleanPrompt, hfToken);
      if (hfResult) return hfResult;
    } catch {
      // Gracefully fall back to deterministic heuristic below
    }
  }

  return heuristicRecommend(cleanPrompt);
}

async function callHuggingFaceModel(
  prompt: string,
  token: string
): Promise<AiVmRecommendation | null> {
  const allowedIds = SYSTEM_CONFIG.OS_IMAGES.map((i) => i.id).join(", ");
  const systemInstruction = `You are a cloud sizing assistant for a mini IaaS console. Max VM size is ${SYSTEM_CONFIG.VCPU_PER_HOST} vCPU and ${SYSTEM_CONFIG.RAM_GB_PER_HOST} GB RAM. Allowed OS image IDs: ${allowedIds}. Reply ONLY with valid JSON: {"name":"slug-name","vcpu":integer,"ram_gb":integer,"os_image":"one-allowed-id","workload_type":"short label","reasoning":"1 concise sentence"}.`;

  const response = await fetch(
    "https://api-inference.huggingface.co/models/mistralai/Mistral-7B-Instruct-v0.3",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        inputs: `<s>[INST] ${systemInstruction}\nUser request: ${prompt} [/INST]`,
        parameters: { max_new_tokens: 180, temperature: 0.2, return_full_text: false },
      }),
      signal: AbortSignal.timeout(7000),
    }
  );

  if (!response.ok) return null;
  const data = (await response.json()) as Array<{ generated_text?: string }>;
  const raw = data?.[0]?.generated_text ?? "";
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return null;

  const parsed = JSON.parse(match[0]) as {
    name?: string;
    vcpu?: number;
    ram_gb?: number;
    os_image?: string;
    workload_type?: string;
    reasoning?: string;
  };

  const vcpu = clamp(
    Math.round(Number(parsed.vcpu) || 2),
    SYSTEM_CONFIG.MIN_VCPU_PER_VM,
    SYSTEM_CONFIG.MAX_VCPU_PER_VM
  );
  const ramGb = clamp(
    Math.round(Number(parsed.ram_gb) || 4),
    SYSTEM_CONFIG.MIN_RAM_GB_PER_VM,
    SYSTEM_CONFIG.MAX_RAM_GB_PER_VM
  );
  const img =
    SYSTEM_CONFIG.OS_IMAGES.find((i) => i.id === parsed.os_image) ??
    SYSTEM_CONFIG.OS_IMAGES[0];

  return {
    name: sanitizeVmName(parsed.name || "ai-recommended-vm"),
    vcpu,
    ram_gb: ramGb,
    os_image: img.id,
    os_image_name: img.name,
    workload_type: parsed.workload_type || "Custom Workload",
    reasoning:
      parsed.reasoning ||
      `Sized by Hugging Face model based on your request: "${prompt.slice(0, 80)}".`,
    estimated_cost_per_hour: round2(
      vcpu * SYSTEM_CONFIG.BILLING_RATE_VCPU_PER_HOUR +
        ramGb * SYSTEM_CONFIG.BILLING_RATE_RAM_GB_PER_HOUR
    ),
    source: "huggingface",
  };
}

function heuristicRecommend(prompt: string): AiVmRecommendation {
  const p = prompt.toLowerCase();

  // Extract explicit student/user count if mentioned (e.g., "40 students", "60 users")
  const userMatch = p.match(/(\d+)\s*(student|user|client|people|dev|member|seat|concurrent)/i);
  const count = userMatch ? parseInt(userMatch[1], 10) : 0;

  let vcpu = 2;
  let ramGb = 4;
  let osImageId = "ubuntu-24.04";
  let workloadType = "General Purpose Lab";
  let name = "lab-vm-node";
  let reasoning = "";

  if (
    p.includes("ml") ||
    p.includes("machine learning") ||
    p.includes("deep learning") ||
    p.includes("ai") ||
    p.includes("pytorch") ||
    p.includes("tensorflow") ||
    p.includes("llm") ||
    p.includes("training")
  ) {
    vcpu = count >= 20 ? 12 : 8;
    ramGb = count >= 20 ? 24 : 16;
    osImageId = "ubuntu-python-ml";
    workloadType = "AI / ML Training";
    name = "ml-training-vm";
    reasoning =
      "ML training and notebook workloads require high RAM bandwidth and multi-core CPU throughput, paired with the pre-configured Python & ML Lab image.";
  } else if (
    p.includes("python") ||
    p.includes("jupyter") ||
    p.includes("data science") ||
    p.includes("pandas") ||
    p.includes("analytics")
  ) {
    osImageId = "ubuntu-python-ml";
    workloadType = "Python / Jupyter Lab";
    name = count > 0 ? `py-lab-${count}u` : "python-lab-vm";
    if (count >= 40) {
      vcpu = 8;
      ramGb = 16;
      reasoning = `For ${count} concurrent Python lab students, 8 vCPU and 16 GB RAM provides ~400 MB RAM/student plus Jupyter kernel headroom without starving the host.`;
    } else if (count >= 20) {
      vcpu = 6;
      ramGb = 12;
      reasoning = `Sized for ~${count} students running Python scripts/notebooks simultaneously with comfortable memory safety margin.`;
    } else {
      vcpu = 4;
      ramGb = 8;
      reasoning =
        "Pre-installed Python 3.12, JupyterLab, and NumPy/Pandas image with enough headroom for interactive data science labs.";
    }
  } else if (
    p.includes("redis") ||
    p.includes("cache") ||
    p.includes("micro") ||
    p.includes("tiny") ||
    p.includes("lightweight") ||
    p.includes("alpine") ||
    p.includes("static") ||
    p.includes("cron") ||
    p.includes("nginx")
  ) {
    vcpu = 1;
    ramGb = 1;
    osImageId = "alpine-3.20";
    workloadType = "Lightweight Service";
    name = p.includes("redis") ? "redis-cache-01" : "mini-service-01";
    reasoning =
      "Alpine Linux 3.20 has a minimal footprint ideal for caches, reverse proxies, and lightweight microservices — keeps billing under ₹4/hour.";
  } else if (
    p.includes("database") ||
    p.includes("postgres") ||
    p.includes("mysql") ||
    p.includes("mongo") ||
    p.includes("db") ||
    p.includes("sql")
  ) {
    vcpu = count >= 50 ? 6 : 4;
    ramGb = count >= 50 ? 16 : 8;
    osImageId = "debian-12";
    workloadType = "Database Server";
    name = "db-server-01";
    reasoning =
      "Databases benefit most from extra RAM for buffer caching and query plans; Debian 12 Bookworm offers maximum long-term stability.";
  } else if (
    p.includes("devops") ||
    p.includes("jenkins") ||
    p.includes("kubernetes") ||
    p.includes("docker") ||
    p.includes("ci/cd") ||
    p.includes("enterprise") ||
    p.includes("rhel") ||
    p.includes("redhat") ||
    p.includes("selinux")
  ) {
    vcpu = 4;
    ramGb = 8;
    osImageId = "rocky-9";
    workloadType = "DevOps & CI/CD";
    name = "devops-runner-01";
    reasoning =
      "Rocky Linux 9 matches RHEL enterprise environments, with 4 vCPU and 8 GB RAM for parallel container builds and CI pipelines.";
  } else if (
    p.includes("web") ||
    p.includes("node") ||
    p.includes("react") ||
    p.includes("api") ||
    p.includes("backend") ||
    p.includes("express") ||
    p.includes("flask") ||
    p.includes("django")
  ) {
    vcpu = count >= 100 ? 6 : count >= 30 ? 4 : 2;
    ramGb = count >= 100 ? 12 : count >= 30 ? 8 : 4;
    osImageId = "ubuntu-24.04";
    workloadType = "Web / API Server";
    name = "web-api-01";
    reasoning = `Ubuntu 24.04 LTS is well-suited for Node.js, Python APIs, and reverse proxies${count > 0 ? ` serving ~${count} concurrent users` : ""}.`;
  } else if (p.includes("fedora") || p.includes("podman") || p.includes("rust") || p.includes("go")) {
    vcpu = 2;
    ramGb = 4;
    osImageId = "fedora-41";
    workloadType = "Modern Dev Box";
    name = "fedora-dev-01";
    reasoning =
      "Fedora 41 Server ships the newest Linux kernel, Podman, and up-to-date toolchains for modern systems programming labs.";
  } else if (count > 0) {
    vcpu = clamp(Math.ceil(count / 6), 2, 12);
    ramGb = clamp(Math.ceil(count / 3), 2, 24);
    reasoning = `Scaled general-purpose Ubuntu 24.04 LTS VM to accommodate ${count} users with balanced vCPU and RAM allocation.`;
  } else {
    reasoning =
      "Balanced default Ubuntu 24.04 LTS lab VM (2 vCPU, 4 GB RAM) suitable for coding labs, web apps, and project demos.";
  }

  // Respect explicit "heavy" / "large" / "small" modifiers
  if (p.includes("huge") || p.includes("heavy") || p.includes("massive")) {
    vcpu = Math.max(vcpu, 10);
    ramGb = Math.max(ramGb, 20);
  } else if (p.includes("small") || p.includes("cheap") || p.includes("budget")) {
    vcpu = Math.min(vcpu, 2);
    ramGb = Math.min(ramGb, 2);
  }

  vcpu = clamp(vcpu, SYSTEM_CONFIG.MIN_VCPU_PER_VM, SYSTEM_CONFIG.MAX_VCPU_PER_VM);
  ramGb = clamp(ramGb, SYSTEM_CONFIG.MIN_RAM_GB_PER_VM, SYSTEM_CONFIG.MAX_RAM_GB_PER_VM);

  const img =
    SYSTEM_CONFIG.OS_IMAGES.find((i) => i.id === osImageId) ??
    SYSTEM_CONFIG.OS_IMAGES[0];

  return {
    name: sanitizeVmName(name),
    vcpu,
    ram_gb: ramGb,
    os_image: img.id,
    os_image_name: img.name,
    workload_type: workloadType,
    reasoning,
    estimated_cost_per_hour: round2(
      vcpu * SYSTEM_CONFIG.BILLING_RATE_VCPU_PER_HOUR +
        ramGb * SYSTEM_CONFIG.BILLING_RATE_RAM_GB_PER_HOUR
    ),
    source: "heuristic",
  };
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function sanitizeVmName(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 28) || "lab-vm";
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
