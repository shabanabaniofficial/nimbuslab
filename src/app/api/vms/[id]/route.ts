import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionFromCookies } from "@/lib/auth";
import { db } from "@/lib/db";
import { computeHostsWithStats, selectHostForVm } from "@/lib/scheduler";
import { handleApiError } from "@/lib/api-error";

const patchVmSchema = z.object({
  action: z.enum(["start", "stop", "terminate", "migrate", "set_cpu_load"]),
  target_host_id: z.string().optional(),
  cpu_load_pct: z.number().min(0).max(100).optional(),
});

/**
 * PATCH /api/vms/{id}
 * Mandatory REST API endpoint supporting lifecycle & migration:
 * - start: restarts a Stopped VM on its current host; if full, auto-migrates
 *          to another host that fits, OR rejects with the exact reason.
 * - stop: frees vCPU & RAM while keeping the VM pinned to its host.
 * - terminate: permanently stops & releases capacity (keeps billing audit).
 * - migrate: (admin only) live-migrates a Running VM to a target host if it fits.
 * - set_cpu_load: simulates CPU load for testing the Auto-Scaling Group bonus.
 */
export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const { id } = await context.params;
    const vm = await db.getVmById(id);
    if (!vm) {
      return NextResponse.json({ error: "VM not found." }, { status: 404 });
    }

    // Strict tenant isolation
    if (session.role !== "admin" && vm.tenant_id !== session.tenantId) {
      return NextResponse.json(
        { error: "Forbidden: you can only manage your own virtual machines." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const parsed = patchVmSchema.safeParse({
      ...body,
      cpu_load_pct:
        body?.cpu_load_pct !== undefined ? Number(body.cpu_load_pct) : undefined,
    });
    if (!parsed.success) {
      return NextResponse.json(
        { error: "action must be start, stop, terminate, migrate, or set_cpu_load." },
        { status: 400 }
      );
    }

    const { action, target_host_id, cpu_load_pct } = parsed.data;
    const [hosts, vms, tenants, policy] = await Promise.all([
      db.getHosts(),
      db.getVms(),
      db.getTenants(),
      db.getPlacementPolicy(),
    ]);
    const hostMap = new Map(hosts.map((h) => [h.id, h]));
    const hostsWithStats = computeHostsWithStats(hosts, vms, tenants);
    const now = new Date().toISOString();

    if (action === "set_cpu_load") {
      if (vm.status !== "Running") {
        return NextResponse.json(
          { error: "Cannot adjust CPU load on a non-Running VM." },
          { status: 400 }
        );
      }
      const nextLoad = Math.round(cpu_load_pct ?? 50);
      const updated = await db.updateVm(vm.id, { cpu_load_pct: nextLoad });
      return NextResponse.json({ vm: updated, cpu_load_pct: nextLoad });
    }

    if (action === "stop") {
      if (vm.status !== "Running") {
        return NextResponse.json(
          { error: `VM "${vm.name}" is already ${vm.status}.` },
          { status: 400 }
        );
      }
      const updated = await db.updateVm(vm.id, {
        status: "Stopped",
        cpu_load_pct: 0,
        last_started_at: null,
      });
      const hostName = vm.host_id ? hostMap.get(vm.host_id)?.name ?? vm.host_id : "host";
      await db.appendEvent({
        event_type: "VM_STOPPED",
        vm_id: vm.id,
        vm_name: vm.name,
        tenant_id: vm.tenant_id,
        from_host_id: vm.host_id,
        to_host_id: vm.host_id,
        vcpu: vm.vcpu,
        ram_gb: vm.ram_gb,
        actor: session.email,
        details: `VM stopped (freed ${vm.vcpu} vCPU, ${vm.ram_gb} GB RAM; retained on ${hostName}; metering clock paused)`,
        timestamp: now,
      });
      await db.recordClusterSnapshot();
      return NextResponse.json({
        vm: updated,
        message: `Stopped "${vm.name}". Freed ${vm.vcpu} vCPU and ${vm.ram_gb} GB RAM; VM stays on ${hostName}.`,
      });
    }

    if (action === "terminate") {
      if (vm.status === "Terminated") {
        return NextResponse.json(
          { error: `VM "${vm.name}" is already Terminated.` },
          { status: 400 }
        );
      }
      const wasRunning = vm.status === "Running";
      const updated = await db.updateVm(vm.id, {
        status: "Terminated",
        cpu_load_pct: 0,
        last_started_at: null,
        terminated_at: now,
      });
      await db.appendEvent({
        event_type: "VM_TERMINATED",
        vm_id: vm.id,
        vm_name: vm.name,
        tenant_id: vm.tenant_id,
        from_host_id: vm.host_id,
        to_host_id: null,
        vcpu: vm.vcpu,
        ram_gb: vm.ram_gb,
        actor: session.email,
        details: wasRunning
          ? `VM terminated (released ${vm.vcpu} vCPU, ${vm.ram_gb} GB RAM; metering clock stopped)`
          : `Stopped VM permanently terminated (billing audit preserved)`,
        timestamp: now,
      });
      await db.recordClusterSnapshot();
      return NextResponse.json({
        vm: updated,
        message: `Terminated "${vm.name}". Historical running periods preserved for billing.`,
      });
    }

    if (action === "start") {
      if (vm.status !== "Stopped") {
        return NextResponse.json(
          { error: `Only Stopped VMs can be started (current status: ${vm.status}).` },
          { status: 400 }
        );
      }

      const currentHostStats = vm.host_id
        ? hostsWithStats.find((h) => h.id === vm.host_id)
        : undefined;

      let chosenHostId = vm.host_id;
      let autoMigratedFrom: string | null = null;
      let autoMigratedTo: string | null = null;

      // 1. Check if the VM's pinned host has room to restart
      if (
        currentHostStats &&
        currentHostStats.vcpu_free >= vm.vcpu &&
        currentHostStats.ram_free_gb >= vm.ram_gb
      ) {
        if (currentHostStats.power_state === "powered_off") {
          await db.setHostPowerState(currentHostStats.id, "on");
          await db.appendEvent({
            event_type: "HOST_POWERED_ON",
            vm_id: null,
            vm_name: null,
            tenant_id: null,
            from_host_id: null,
            to_host_id: currentHostStats.id,
            vcpu: null,
            ram_gb: null,
            actor: "system-scheduler",
            details: `Host ${currentHostStats.name} powered on to restart "${vm.name}"`,
            timestamp: now,
          });
        }
        chosenHostId = currentHostStats.id;
      } else {
        // 2. Current host is full -> automatically migrate to another host that fits, OR reject!
        const alt = selectHostForVm(
          hostsWithStats,
          vm.vcpu,
          vm.ram_gb,
          policy,
          vm.host_id ?? undefined
        );

        if (!alt.success || !alt.host) {
          await db.appendEvent({
            event_type: "VM_RESTART_REJECTED",
            vm_id: vm.id,
            vm_name: vm.name,
            tenant_id: vm.tenant_id,
            from_host_id: vm.host_id,
            to_host_id: null,
            vcpu: vm.vcpu,
            ram_gb: vm.ram_gb,
            actor: session.email,
            details: `Restart of "${vm.name}" rejected: ${alt.reason}`,
            timestamp: now,
          });
          return NextResponse.json(
            {
              error: `Cannot restart "${vm.name}": its host is full and ${alt.reason}`,
              reason: alt.reason,
            },
            { status: 409 }
          );
        }

        if (alt.wokeHost) {
          await db.setHostPowerState(alt.host.id, "on");
          await db.appendEvent({
            event_type: "HOST_POWERED_ON",
            vm_id: null,
            vm_name: null,
            tenant_id: null,
            from_host_id: null,
            to_host_id: alt.host.id,
            vcpu: null,
            ram_gb: null,
            actor: "system-scheduler",
            details: `Host ${alt.host.name} powered on for auto-migration restart of "${vm.name}"`,
            timestamp: now,
          });
        }

        autoMigratedFrom = currentHostStats?.name ?? vm.host_id ?? "previous host";
        autoMigratedTo = alt.host.name;
        chosenHostId = alt.host.id;

        await db.appendEvent({
          event_type: "VM_MIGRATED",
          vm_id: vm.id,
          vm_name: vm.name,
          tenant_id: vm.tenant_id,
          from_host_id: vm.host_id,
          to_host_id: alt.host.id,
          vcpu: vm.vcpu,
          ram_gb: vm.ram_gb,
          actor: "system-scheduler",
          details: `Host ${autoMigratedFrom} was full at restart — auto-migrated "${vm.name}" to ${autoMigratedTo} via ${policy}`,
          timestamp: now,
        });
      }

      const updated = await db.updateVm(vm.id, {
        host_id: chosenHostId,
        status: "Running",
        cpu_load_pct: Math.floor(25 + Math.random() * 35),
        last_started_at: now,
      });

      const targetHostName = chosenHostId
        ? hostMap.get(chosenHostId)?.name ?? chosenHostId
        : "host";

      await db.appendEvent({
        event_type: "VM_STARTED",
        vm_id: vm.id,
        vm_name: vm.name,
        tenant_id: vm.tenant_id,
        from_host_id: chosenHostId,
        to_host_id: chosenHostId,
        vcpu: vm.vcpu,
        ram_gb: vm.ram_gb,
        actor: session.email,
        details: autoMigratedTo
          ? `VM restarted after auto-migration from ${autoMigratedFrom} → ${autoMigratedTo} (metering clock resumed)`
          : `VM restarted on ${targetHostName} (metering clock resumed)`,
        timestamp: now,
      });

      await db.recordClusterSnapshot();
      return NextResponse.json({
        vm: updated,
        auto_migrated: Boolean(autoMigratedTo),
        message: autoMigratedTo
          ? `Original host ${autoMigratedFrom} was full — auto-migrated and started "${vm.name}" on ${autoMigratedTo}.`
          : `Started "${vm.name}" on ${targetHostName}.`,
      });
    }

    if (action === "migrate") {
      if (session.role !== "admin") {
        return NextResponse.json(
          { error: "Only administrators can perform live VM migration." },
          { status: 403 }
        );
      }
      if (vm.status !== "Running") {
        return NextResponse.json(
          { error: "Live migration is only supported for Running VMs." },
          { status: 400 }
        );
      }
      if (!target_host_id) {
        return NextResponse.json(
          { error: "target_host_id is required for live migration." },
          { status: 400 }
        );
      }
      if (target_host_id === vm.host_id) {
        return NextResponse.json(
          { error: "VM is already running on the selected host." },
          { status: 400 }
        );
      }

      const targetStats = hostsWithStats.find((h) => h.id === target_host_id);
      if (!targetStats) {
        return NextResponse.json({ error: "Target host not found." }, { status: 404 });
      }

      if (targetStats.vcpu_free < vm.vcpu || targetStats.ram_free_gb < vm.ram_gb) {
        const reason =
          targetStats.ram_free_gb < vm.ram_gb
            ? `${targetStats.name} only has ${targetStats.ram_free_gb} GB free RAM (needs ${vm.ram_gb} GB)`
            : `${targetStats.name} only has ${targetStats.vcpu_free} free vCPU (needs ${vm.vcpu} vCPU)`;
        return NextResponse.json(
          { error: `Live migration rejected: ${reason}` },
          { status: 409 }
        );
      }

      if (targetStats.power_state === "powered_off") {
        await db.setHostPowerState(targetStats.id, "on");
        await db.appendEvent({
          event_type: "HOST_POWERED_ON",
          vm_id: null,
          vm_name: null,
          tenant_id: null,
          from_host_id: null,
          to_host_id: targetStats.id,
          vcpu: null,
          ram_gb: null,
          actor: session.email,
          details: `Host ${targetStats.name} powered on as target for live migration of "${vm.name}"`,
          timestamp: now,
        });
      }

      const fromHostName = vm.host_id
        ? hostMap.get(vm.host_id)?.name ?? vm.host_id
        : "unassigned";

      const updated = await db.updateVm(vm.id, { host_id: targetStats.id });

      await db.appendEvent({
        event_type: "VM_MIGRATED",
        vm_id: vm.id,
        vm_name: vm.name,
        tenant_id: vm.tenant_id,
        from_host_id: vm.host_id,
        to_host_id: targetStats.id,
        vcpu: vm.vcpu,
        ram_gb: vm.ram_gb,
        actor: session.email,
        details: `Admin live-migrated "${vm.name}" (${vm.vcpu} vCPU, ${vm.ram_gb} GB RAM) from ${fromHostName} → ${targetStats.name} (zero downtime)`,
        timestamp: now,
      });

      await db.recordClusterSnapshot();
      return NextResponse.json({
        vm: updated,
        from_host: fromHostName,
        to_host: targetStats.name,
        message: `Live-migrated "${vm.name}" from ${fromHostName} to ${targetStats.name}.`,
      });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (err) {
    return handleApiError(err);
  }
}
