/**
 * NimbusLab — Single Source of Truth System Configuration
 * --------------------------------------------------------------------------
 * Cloud Hackathon 2026 · Problem 1 · ABES Engineering College, Ghaziabad
 *
 * ALL mandatory page-1 system parameters live in this ONE file so they are
 * easy to inspect, verify, and modify live during the viva evaluation.
 */

export type PlacementPolicy = "Best-Fit" | "First-Fit";

export interface OsImageSpec {
  id: string;
  name: string;
  family: string;
  version: string;
  description: string;
  minVcpu: number;
  minRamGb: number;
  recommendedVcpu: number;
  recommendedRamGb: number;
  tag: string;
}

export const SYSTEM_CONFIG = {
  /** Hackathon identity (overridable via environment variables) */
  APP_NAME: "NimbusLab",
  STUDENT_NAME: "Shabana Bano",
  CLASS_SECTION: "CSE - 34",
  BRANCH: "CSE",
  COURSE_DEGREE: "B.Tech",
  INSTITUTION: "ABES Engineering College, Ghaziabad",
  COURSE: "Fundamental Cloud Computing (25VA302)",
  PROBLEM_NUMBER: 1,
  DEFAULT_ROLL_NO: "2026b01030004",

  /** Physical datacenter pool parameters (Page 1 mandatory values) */
  PHYSICAL_HOSTS: 4,
  CORES_PER_HOST: 16,
  RAM_GB_PER_HOST: 32,

  /**
   * CPU overcommit ratio = 1.5 -> 16 * 1.5 = 24 vCPU per host.
   * RAM is NEVER overcommitted (always 1.0x -> 32 GB usable per host).
   */
  CPU_OVERCOMMIT: 1.5,
  get VCPU_PER_HOST(): number {
    return Math.floor(this.CORES_PER_HOST * this.CPU_OVERCOMMIT);
  },

  /** Default VM placement policy. Admin can switch live to "First-Fit". */
  DEFAULT_PLACEMENT_POLICY: "Best-Fit" as PlacementPolicy,

  /** Billing rates (Indian Rupees) computed strictly from Running periods */
  BILLING_RATE_VCPU_PER_HOUR: 3.0, // ₹3 per vCPU-hour
  BILLING_RATE_RAM_GB_PER_HOUR: 0.5, // ₹0.50 per GB-hour of RAM
  CURRENCY_SYMBOL: "₹",

  /** Consolidation & green computing estimates */
  HOST_IDLE_WATTS: 150, // Typical rack server idle draw in Watts
  ELECTRICITY_RATE_INR_PER_KWH: 8.0, // Approximate campus electricity tariff
  CO2_KG_PER_KWH: 0.71, // India grid average emission factor

  /** Supported placement policies */
  PLACEMENT_POLICIES: ["Best-Fit", "First-Fit"] as const,

  /** OS Image Catalogue (6 images — exceeds minimum requirement of 4) */
  OS_IMAGES: [
    {
      id: "ubuntu-24.04",
      name: "Ubuntu 24.04 LTS",
      family: "Debian/Ubuntu",
      version: "24.04.2",
      description: "General-purpose lab VM for C/C++, Java, Node.js, and Docker labs.",
      minVcpu: 1,
      minRamGb: 1,
      recommendedVcpu: 2,
      recommendedRamGb: 4,
      tag: "Most Popular",
    },
    {
      id: "ubuntu-python-ml",
      name: "Ubuntu 24.04 Python & ML Lab",
      family: "Ubuntu/AI",
      version: "24.04-py312",
      description: "Pre-configured Python 3.12, JupyterLab, NumPy, Pandas, and scikit-learn.",
      minVcpu: 2,
      minRamGb: 4,
      recommendedVcpu: 4,
      recommendedRamGb: 8,
      tag: "Lab Ready",
    },
    {
      id: "debian-12",
      name: "Debian 12 Bookworm",
      family: "Debian",
      version: "12.9",
      description: "Rock-solid minimal Linux image ideal for web servers and databases.",
      minVcpu: 1,
      minRamGb: 1,
      recommendedVcpu: 2,
      recommendedRamGb: 2,
      tag: "Stable",
    },
    {
      id: "alpine-3.20",
      name: "Alpine Linux 3.20",
      family: "Alpine",
      version: "3.20.4",
      description: "Ultra-lightweight musl Linux image for microservices, Redis, and CI runners.",
      minVcpu: 1,
      minRamGb: 1,
      recommendedVcpu: 1,
      recommendedRamGb: 1,
      tag: "Lightweight",
    },
    {
      id: "rocky-9",
      name: "Rocky Linux 9",
      family: "RHEL-Compatible",
      version: "9.5",
      description: "Enterprise RHEL-compatible Linux for DevOps, SELinux, and networking labs.",
      minVcpu: 2,
      minRamGb: 2,
      recommendedVcpu: 4,
      recommendedRamGb: 8,
      tag: "Enterprise",
    },
    {
      id: "fedora-41",
      name: "Fedora 41 Server",
      family: "Fedora",
      version: "41",
      description: "Modern Linux kernel with Podman and latest compilers for project groups.",
      minVcpu: 1,
      minRamGb: 2,
      recommendedVcpu: 2,
      recommendedRamGb: 4,
      tag: "Modern",
    },
  ] as OsImageSpec[],

  /** Allowed VM resource bounds per request */
  MIN_VCPU_PER_VM: 1,
  MAX_VCPU_PER_VM: 24,
  MIN_RAM_GB_PER_VM: 1,
  MAX_RAM_GB_PER_VM: 32,

  /** Host seed blueprint (4 physical servers in ABES Data Centre) */
  INITIAL_HOSTS: [
    { id: "host-1", name: "node-01", zone: "Rack-A" },
    { id: "host-2", name: "node-02", zone: "Rack-A" },
    { id: "host-3", name: "node-03", zone: "Rack-B" },
    { id: "host-4", name: "node-04", zone: "Rack-B" },
  ],
};

/** Helper to safely resolve the current Roll No from environment */
export function getRollNo(): string {
  return (process.env.ROLL_NO || SYSTEM_CONFIG.DEFAULT_ROLL_NO).trim();
}

/** Helper to resolve the current deployed Git commit SHA */
export function getCommitSha(): string {
  const sha =
    process.env.GIT_COMMIT_SHA ||
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.COMMIT_SHA ||
    "local-dev";
  return sha.length > 7 && sha !== "local-dev" ? sha.slice(0, 7) : sha;
}

/** Public JSON-serializable snapshot sent to the dashboard UI */
export function getPublicSystemConfig() {
  return {
    appName: SYSTEM_CONFIG.APP_NAME,
    institution: SYSTEM_CONFIG.INSTITUTION,
    course: SYSTEM_CONFIG.COURSE,
    problemNumber: SYSTEM_CONFIG.PROBLEM_NUMBER,
    physicalHosts: SYSTEM_CONFIG.PHYSICAL_HOSTS,
    coresPerHost: SYSTEM_CONFIG.CORES_PER_HOST,
    ramGbPerHost: SYSTEM_CONFIG.RAM_GB_PER_HOST,
    cpuOvercommit: SYSTEM_CONFIG.CPU_OVERCOMMIT,
    vcpuPerHost: SYSTEM_CONFIG.VCPU_PER_HOST,
    defaultPlacementPolicy: SYSTEM_CONFIG.DEFAULT_PLACEMENT_POLICY,
    billingRateVcpuPerHour: SYSTEM_CONFIG.BILLING_RATE_VCPU_PER_HOUR,
    billingRateRamGbPerHour: SYSTEM_CONFIG.BILLING_RATE_RAM_GB_PER_HOUR,
    currencySymbol: SYSTEM_CONFIG.CURRENCY_SYMBOL,
    hostIdleWatts: SYSTEM_CONFIG.HOST_IDLE_WATTS,
    electricityRateInrPerKwh: SYSTEM_CONFIG.ELECTRICITY_RATE_INR_PER_KWH,
    co2KgPerKwh: SYSTEM_CONFIG.CO2_KG_PER_KWH,
    placementPolicies: [...SYSTEM_CONFIG.PLACEMENT_POLICIES],
    osImages: SYSTEM_CONFIG.OS_IMAGES,
  };
}
