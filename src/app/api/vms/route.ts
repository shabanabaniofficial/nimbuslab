import { NextResponse } from "next/server";
import { z } from "zod";
import { SYSTEM_CONFIG } from "@/config/system.config";
import { getSessionFromCookies } from "@/lib/auth";
import { db, newId } from "@/lib/db";
import { computeHostsWithStats, selectHostForVm } from "@/lib/scheduler";
import { handleApiError } from "@/lib/api-error";

export const dynamic = "force-dynamic";

/**
 * GET /api/vms
 * Strict tenant isolation: tenants see ONLY their own VMs; admins see all VMs.
 */
export async function GET() {
  try {
    const session = await getSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const [vms, tenants, hosts] = await Promise.all([
      db.getVms(),
      db.getTenants(),
      db.getHosts(),
    ]);

    const visible =
      session.role === "admin"
        ? vms
        : vms.filter((v) => v.tenant_id === session.tenantId);

    const tenantMap = new Map(tenants.map((t) => [t.id, t.name]));
    const hostMap = new Map(hosts.map((h) => [h.id, h.name]));
    const imgMap = new Map(SYSTEM_CONFIG.OS_IMAGES.map((i) => [i.id, i.name]));

    const enriched = visible.map((vm) => ({
      ...vm,
      tenant_name: tenantMap.get(vm.tenant_id) ?? vm.tenant_id,
      host_name: vm.host_id ? hostMap.get(vm.host_id) ?? vm.host_id : "Unassigned",
      os_image_name: imgMap.get(vm.os_image) ?? vm.os_image,
    }));

    return NextResponse.json({ vms: enriched });
  } catch (err) {
    return handleApiError(err);
  }
}

const createVmSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "VM name must be at least 2 characters.")
    .max(40, "VM name must be 40 characters or fewer."),
  tenant_id: z.string().optional(),
  vcpu: z
    .number()
    .int()
    .min(SYSTEM_CONFIG.MIN_VCPU_PER_VM)
    .max(SYSTEM_CONFIG.MAX_VCPU_PER_VM),
  ram_gb: z
    .number()
    .int()
    .min(SYSTEM_CONFIG.MIN_RAM_GB_PER_VM)
    .max(SYSTEM_CONFIG.MAX_RAM_GB_PER_VM),
  os_image: z.string().min(1),
  cpu_load_pct: z.number().min(0).max(100).optional(),
  asg_id: z.string().nullable().optional(),
});

/**
 * POST /api/vms
 * Mandatory REST API endpoint: places a new VM using the active placement policy
 * (Best-Fit or First-Fit). If no host fits, rejects with HTTP 409 and the EXACT reason.
 */
export async function POST(req: Request) {
  try {
    const session = await getSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const body = await req.json();
    const parsed = createVmSchema.safeParse({
      ...body,
      vcpu: Number(body?.vcpu),
      ram_gb: Number(body?.ram_gb),
      cpu_load_pct:
        body?.cpu_load_pct !== undefined ? Number(body.cpu_load_pct) : undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Invalid VM request. Check name, vCPU (1-24), RAM (1-32 GB), and OS image.",
        },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const osImage = SYSTEM_CONFIG.OS_IMAGES.find((i) => i.id === data.os_image);
    if (!osImage) {
      return NextResponse.json(
        { error: `Unknown OS image '${data.os_image}'. Pick one from the catalogue.` },
        { status: 400 }
      );
    }

    // Tenant isolation: non-admin users can only create VMs under their own tenant_id
    const targetTenantId =
      session.role === "admin" && data.tenant_id ? data.tenant_id : session.tenantId;
    const tenant = await db.getTenantById(targetTenantId);
    if (!tenant) {
      return NextResponse.json({ error: "Target tenant not found." }, { status: 404 });
    }

    const [hosts, vms, tenants, policy] = await Promise.all([
      db.getHosts(),
      db.getVms(),
      db.getTenants(),
      db.getPlacementPolicy(),
    ]);

    const hostsWithStats = computeHostsWithStats(hosts, vms, tenants);
    const placement = selectHostForVm(
      hostsWithStats,
      data.vcpu,
      data.ram_gb,
      policy
    );

    if (!placement.success || !placement.host) {
      await db.appendEvent({
        event_type: "VM_CREATE_REJECTED",
        vm_id: null,
        vm_name: data.name,
        tenant_id: targetTenantId,
        from_host_id: null,
        to_host_id: null,
        vcpu: data.vcpu,
        ram_gb: data.ram_gb,
        actor: session.email,
        details: `VM "${data.name}" (${data.vcpu} vCPU, ${data.ram_gb} GB RAM) rejected: ${placement.reason}`,
      });

      return NextResponse.json(
        {
          error: `Cannot create VM "${data.name}": ${placement.reason}`,
          reason: placement.reason,
          policy_used: policy,
        },
        { status: 409 }
      );
    }

    const targetHost = placement.host;

    // Auto-wake host if consolidation had powered it off
    if (placement.wokeHost) {
      await db.setHostPowerState(targetHost.id, "on");
      await db.appendEvent({
        event_type: "HOST_POWERED_ON",
        vm_id: null,
        vm_name: null,
        tenant_id: null,
        from_host_id: null,
        to_host_id: targetHost.id,
        vcpu: null,
        ram_gb: null,
        actor: "system-scheduler",
        details: `Host ${targetHost.name} auto-powered on to fit VM "${data.name}"`,
      });
    }

    const now = new Date().toISOString();
    const vm = await db.createVm({
      id: newId("vm"),
      name: data.name,
      tenant_id: targetTenantId,
      host_id: targetHost.id,
      vcpu: data.vcpu,
      ram_gb: data.ram_gb,
      os_image: osImage.id,
      status: "Running",
      cpu_load_pct: data.cpu_load_pct ?? Math.floor(25 + Math.random() * 35),
      asg_id: data.asg_id ?? null,
      last_started_at: now,
      created_at: now,
      terminated_at: null,
    });

    await db.appendEvent({
      event_type: "VM_CREATED",
      vm_id: vm.id,
      vm_name: vm.name,
      tenant_id: vm.tenant_id,
      from_host_id: null,
      to_host_id: targetHost.id,
      vcpu: vm.vcpu,
      ram_gb: vm.ram_gb,
      actor: session.email,
      details: `Placed on ${targetHost.name} via ${policy} (${vm.vcpu} vCPU, ${vm.ram_gb} GB RAM, ${osImage.name})`,
      timestamp: now,
    });

    await db.appendEvent({
      event_type: "VM_STARTED",
      vm_id: vm.id,
      vm_name: vm.name,
      tenant_id: vm.tenant_id,
      from_host_id: targetHost.id,
      to_host_id: targetHost.id,
      vcpu: vm.vcpu,
      ram_gb: vm.ram_gb,
      actor: session.email,
      details: `VM started on ${targetHost.name} (metering clock started)`,
      timestamp: now,
    });

    await db.recordClusterSnapshot();

    return NextResponse.json(
      {
        vm: {
          ...vm,
          tenant_name: tenant.name,
          host_name: targetHost.name,
          os_image_name: osImage.name,
        },
        placed_on_host: targetHost.name,
        policy_used: policy,
        woke_host: Boolean(placement.wokeHost),
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
