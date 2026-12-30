import { NextResponse } from "next/server";
import { z } from "zod";
import { SYSTEM_CONFIG } from "@/config/system.config";
import { getSessionFromCookies } from "@/lib/auth";
import { db, newId } from "@/lib/db";
import { handleApiError } from "@/lib/api-error";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await getSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const [groups, vms, tenants] = await Promise.all([
      db.getAutoScaleGroups(),
      db.getVms(),
      db.getTenants(),
    ]);

    const visibleGroups =
      session.role === "admin"
        ? groups
        : groups.filter((g) => g.tenant_id === session.tenantId);
    const tenantMap = new Map(tenants.map((t) => [t.id, t.name]));

    const enriched = visibleGroups.map((g) => {
      const runningMembers = vms.filter(
        (v) => v.asg_id === g.id && v.status === "Running"
      );
      const avgCpu =
        runningMembers.length > 0
          ? Math.round(
              (runningMembers.reduce((s, v) => s + v.cpu_load_pct, 0) /
                runningMembers.length) *
                10
            ) / 10
          : 0;
      return {
        ...g,
        tenant_name: tenantMap.get(g.tenant_id) ?? g.tenant_id,
        current_instances: runningMembers.length,
        avg_cpu_pct: avgCpu,
        vm_ids: runningMembers.map((v) => v.id),
        should_scale:
          g.enabled &&
          avgCpu >= g.cpu_threshold &&
          runningMembers.length < g.max_instances,
      };
    });

    return NextResponse.json({ groups: enriched });
  } catch (err) {
    return handleApiError(err);
  }
}

const createAsgSchema = z.object({
  name: z.string().min(2).max(50),
  tenant_id: z.string().optional(),
  template_prefix: z.string().min(2).max(24),
  vcpu: z.number().int().min(1).max(16),
  ram_gb: z.number().int().min(1).max(32),
  os_image: z.string().min(1),
  cpu_threshold: z.number().min(20).max(95),
  min_instances: z.number().int().min(1).max(6),
  max_instances: z.number().int().min(1).max(10),
});

export async function POST(req: Request) {
  try {
    const session = await getSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    const body = await req.json();
    const parsed = createAsgSchema.safeParse({
      ...body,
      vcpu: Number(body?.vcpu),
      ram_gb: Number(body?.ram_gb),
      cpu_threshold: Number(body?.cpu_threshold),
      min_instances: Number(body?.min_instances),
      max_instances: Number(body?.max_instances),
    });

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid auto-scaling group configuration." },
        { status: 400 }
      );
    }

    const data = parsed.data;
    if (!SYSTEM_CONFIG.OS_IMAGES.some((i) => i.id === data.os_image)) {
      return NextResponse.json({ error: "Invalid OS image." }, { status: 400 });
    }
    if (data.max_instances < data.min_instances) {
      return NextResponse.json(
        { error: "max_instances must be >= min_instances." },
        { status: 400 }
      );
    }

    const tenantId =
      session.role === "admin" && data.tenant_id ? data.tenant_id : session.tenantId;

    const group = await db.createAutoScaleGroup({
      id: newId("asg"),
      name: data.name.trim(),
      tenant_id: tenantId,
      template_prefix: data.template_prefix.trim().toLowerCase().replace(/[^a-z0-9-]/g, "-"),
      vcpu: data.vcpu,
      ram_gb: data.ram_gb,
      os_image: data.os_image,
      cpu_threshold: data.cpu_threshold,
      min_instances: data.min_instances,
      max_instances: data.max_instances,
      enabled: true,
      created_at: new Date().toISOString(),
    });

    return NextResponse.json({ group }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
