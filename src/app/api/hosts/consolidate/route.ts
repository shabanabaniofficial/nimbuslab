import { NextResponse } from "next/server";
import { getSessionFromCookies } from "@/lib/auth";
import { db } from "@/lib/db";
import { planConsolidation } from "@/lib/scheduler";
import { handleApiError } from "@/lib/api-error";

/**
 * POST /api/hosts/consolidate (Bonus Feature — Admin only)
 * Packs Running VMs onto fewer physical hosts, marks empty hosts as powered_off,
 * logs every migration and power-off event, and returns energy saved metrics.
 */
export async function POST() {
  try {
    const session = await getSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    if (session.role !== "admin") {
      return NextResponse.json(
        { error: "Only administrators can run cluster consolidation." },
        { status: 403 }
      );
    }

    const [hosts, vms] = await Promise.all([db.getHosts(), db.getVms()]);
    const plan = planConsolidation(hosts, vms);

    // Apply planned migrations persistently
    for (const mig of plan.migrations) {
      const vm = vms.find((v) => v.id === mig.vm_id);
      await db.updateVm(mig.vm_id, { host_id: mig.to_host_id });
      await db.appendEvent({
        event_type: "VM_MIGRATED",
        vm_id: mig.vm_id,
        vm_name: mig.vm_name,
        tenant_id: vm?.tenant_id ?? null,
        from_host_id: mig.from_host_id,
        to_host_id: mig.to_host_id,
        vcpu: mig.vcpu,
        ram_gb: mig.ram_gb,
        actor: session.email,
        details: `Consolidation live-migrated ${mig.vm_name} from ${mig.from_host_name} → ${mig.to_host_name}`,
      });
    }

    // Power off completely evacuated hosts
    for (const host of plan.powered_off_hosts) {
      await db.setHostPowerState(host.id, "powered_off");
      await db.appendEvent({
        event_type: "HOST_POWERED_OFF",
        vm_id: null,
        vm_name: null,
        tenant_id: null,
        from_host_id: host.id,
        to_host_id: null,
        vcpu: null,
        ram_gb: null,
        actor: session.email,
        details: `Host ${host.name} powered off after consolidation (saving 150 W idle power)`,
      });
    }

    await db.appendEvent({
      event_type: "CONSOLIDATION_RUN",
      vm_id: null,
      vm_name: null,
      tenant_id: null,
      from_host_id: null,
      to_host_id: null,
      vcpu: null,
      ram_gb: null,
      actor: session.email,
      details: plan.message,
    });

    await db.recordClusterSnapshot();
    return NextResponse.json(plan);
  } catch (err) {
    return handleApiError(err);
  }
}
