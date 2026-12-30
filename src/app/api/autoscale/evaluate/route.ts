import { NextResponse } from "next/server";
import { getSessionFromCookies } from "@/lib/auth";
import { db, newId } from "@/lib/db";
import { computeHostsWithStats, selectHostForVm } from "@/lib/scheduler";
import { handleApiError } from "@/lib/api-error";

/**
 * POST /api/autoscale/evaluate (Bonus Feature — Elasticity!)
 * Checks every enabled Auto-Scaling Group. If its Running VMs' average CPU
 * exceeds `cpu_threshold` and current instance count < `max_instances`,
 * launches a new VM from the template using the active placement policy.
 */
export async function POST(req: Request) {
  try {
    const session = await getSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const targetGroupId = typeof body?.group_id === "string" ? body.group_id : null;

    const [groups, hosts, vms, tenants, policy] = await Promise.all([
      db.getAutoScaleGroups(),
      db.getHosts(),
      db.getVms(),
      db.getTenants(),
      db.getPlacementPolicy(),
    ]);

    const visibleGroups = groups.filter((g) => {
      if (targetGroupId && g.id !== targetGroupId) return false;
      if (session.role !== "admin" && g.tenant_id !== session.tenantId) return false;
      return g.enabled;
    });

    const actions: Array<{
      group_id: string;
      group_name: string;
      avg_cpu_pct: number;
      threshold: number;
      result: "scaled_out" | "rejected" | "healthy" | "at_max";
      message: string;
      new_vm_name?: string;
      placed_on_host?: string;
    }> = [];

    const workingVms = [...vms];

    for (const g of visibleGroups) {
      const runningMembers = workingVms.filter(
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

      if (avgCpu < g.cpu_threshold) {
        actions.push({
          group_id: g.id,
          group_name: g.name,
          avg_cpu_pct: avgCpu,
          threshold: g.cpu_threshold,
          result: "healthy",
          message: `Average CPU ${avgCpu}% is below threshold (${g.cpu_threshold}%). No scale-out needed.`,
        });
        continue;
      }

      if (runningMembers.length >= g.max_instances) {
        actions.push({
          group_id: g.id,
          group_name: g.name,
          avg_cpu_pct: avgCpu,
          threshold: g.cpu_threshold,
          result: "at_max",
          message: `Average CPU ${avgCpu}% >= ${g.cpu_threshold}%, but already at max instances (${g.max_instances}).`,
        });
        continue;
      }

      const hostsStats = computeHostsWithStats(hosts, workingVms, tenants);
      const placement = selectHostForVm(hostsStats, g.vcpu, g.ram_gb, policy);

      if (!placement.success || !placement.host) {
        actions.push({
          group_id: g.id,
          group_name: g.name,
          avg_cpu_pct: avgCpu,
          threshold: g.cpu_threshold,
          result: "rejected",
          message: `Scale-out triggered (${avgCpu}% >= ${g.cpu_threshold}%) but rejected: ${placement.reason}`,
        });
        continue;
      }

      if (placement.wokeHost) {
        await db.setHostPowerState(placement.host.id, "on");
        placement.host.power_state = "on";
      }

      const nextIndex = String(runningMembers.length + 1).padStart(2, "0");
      const newVmName = `${g.template_prefix}-${nextIndex}-${Math.floor(10 + Math.random() * 89)}`;
      const now = new Date().toISOString();

      // Distribute load after scale-out so new average reflects elasticity!
      const newVm = await db.createVm({
        id: newId("vm"),
        name: newVmName,
        tenant_id: g.tenant_id,
        host_id: placement.host.id,
        vcpu: g.vcpu,
        ram_gb: g.ram_gb,
        os_image: g.os_image,
        status: "Running",
        cpu_load_pct: 32,
        asg_id: g.id,
        last_started_at: now,
        created_at: now,
        terminated_at: null,
      });

      // Lower existing members' load modestly to model load balancing across the new instance
      const relievedLoad = Math.max(30, Math.round(avgCpu * 0.65));
      for (const member of runningMembers) {
        await db.updateVm(member.id, { cpu_load_pct: relievedLoad });
        member.cpu_load_pct = relievedLoad;
      }

      workingVms.push(newVm);

      await db.appendEvent({
        event_type: "ASG_SCALED_OUT",
        vm_id: newVm.id,
        vm_name: newVm.name,
        tenant_id: g.tenant_id,
        from_host_id: null,
        to_host_id: placement.host.id,
        vcpu: newVm.vcpu,
        ram_gb: newVm.ram_gb,
        actor: "autoscaler",
        details: `ASG "${g.name}" avg CPU ${avgCpu}% ≥ ${g.cpu_threshold}% → launched "${newVm.name}" on ${placement.host.name} via ${policy}`,
        timestamp: now,
      });

      await db.appendEvent({
        event_type: "VM_STARTED",
        vm_id: newVm.id,
        vm_name: newVm.name,
        tenant_id: g.tenant_id,
        from_host_id: placement.host.id,
        to_host_id: placement.host.id,
        vcpu: newVm.vcpu,
        ram_gb: newVm.ram_gb,
        actor: "autoscaler",
        details: `Auto-scaled VM started on ${placement.host.name} (metering clock started)`,
        timestamp: now,
      });

      await db.recordClusterSnapshot();

      actions.push({
        group_id: g.id,
        group_name: g.name,
        avg_cpu_pct: avgCpu,
        threshold: g.cpu_threshold,
        result: "scaled_out",
        new_vm_name: newVm.name,
        placed_on_host: placement.host.name,
        message: `Scaled out "${g.name}"! Avg CPU ${avgCpu}% exceeded ${g.cpu_threshold}% — launched "${newVm.name}" on ${placement.host.name}.`,
      });
    }

    return NextResponse.json({ actions });
  } catch (err) {
    return handleApiError(err);
  }
}
