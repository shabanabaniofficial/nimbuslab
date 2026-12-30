import { NextResponse } from "next/server";
import { getSessionFromCookies } from "@/lib/auth";
import { db } from "@/lib/db";
import { computeHostsWithStats } from "@/lib/scheduler";
import { handleApiError } from "@/lib/api-error";

export const dynamic = "force-dynamic";

/**
 * GET /api/hosts
 * Returns physical & virtual capacity (after 1.5x CPU overcommit),
 * live used and free resources, power state, and placement policy.
 *
 * Tenant isolation: tenants see host aggregate capacity (resource pool visibility)
 * and ONLY their own VM chips; admins see every VM across every tenant.
 */
export async function GET() {
  try {
    const session = await getSessionFromCookies();
    const [hosts, vms, tenants, policy] = await Promise.all([
      db.getHosts(),
      db.getVms(),
      db.getTenants(),
      db.getPlacementPolicy(),
    ]);

    const isAdmin = session?.role === "admin";
    const fullStats = computeHostsWithStats(hosts, vms, tenants, isAdmin);

    const sanitizedHosts = fullStats.map((h) => ({
      ...h,
      vms: isAdmin
        ? h.vms
        : session
          ? h.vms.filter((vm) => vm.tenant_id === session.tenantId)
          : [],
    }));

    const summary = sanitizedHosts.reduce(
      (acc, h) => {
        acc.total_hosts += 1;
        if (h.power_state === "on") acc.active_hosts += 1;
        else acc.powered_off_hosts += 1;
        acc.total_physical_cores += h.physical_cores;
        acc.total_vcpu_capacity += h.vcpu_capacity;
        acc.total_vcpu_used += h.vcpu_used;
        acc.total_ram_capacity_gb += h.ram_gb;
        acc.total_ram_used_gb += h.ram_used_gb;
        acc.total_running_vms += h.running_vm_count;
        acc.total_stopped_vms += h.stopped_vm_count;
        return acc;
      },
      {
        total_hosts: 0,
        active_hosts: 0,
        powered_off_hosts: 0,
        total_physical_cores: 0,
        total_vcpu_capacity: 0,
        total_vcpu_used: 0,
        total_ram_capacity_gb: 0,
        total_ram_used_gb: 0,
        total_running_vms: 0,
        total_stopped_vms: 0,
      }
    );

    return NextResponse.json({
      placement_policy: policy,
      summary,
      hosts: sanitizedHosts,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
