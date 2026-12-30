import { SYSTEM_CONFIG, type PlacementPolicy } from "@/config/system.config";
import type {
  BillingPeriod,
  ConsolidationResult,
  EventLogRecord,
  HostRecord,
  HostWithStats,
  TenantBillReport,
  TenantRecord,
  VmBillingSummary,
  VmRecord,
} from "@/types";

/**
 * Compute live host resource utilization.
 *
 * IMPORTANT:
 * - Only `Running` VMs consume vCPU and RAM on their host.
 * - `Stopped` VMs stay assigned to their host (for fast restart),
 *   but FREE 100% of their CPU and RAM.
 * - `Terminated` VMs consume zero resources and are excluded from live host lists.
 */
export function computeHostsWithStats(
  hosts: HostRecord[],
  vms: VmRecord[],
  tenants: TenantRecord[],
  includeTenantNames = true
): HostWithStats[] {
  const tenantMap = new Map(tenants.map((t) => [t.id, t.name]));

  return hosts.map((host) => {
    const hostVms = vms.filter(
      (vm) => vm.host_id === host.id && vm.status !== "Terminated"
    );
    const runningVms = hostVms.filter((vm) => vm.status === "Running");
    const stoppedVms = hostVms.filter((vm) => vm.status === "Stopped");

    const vcpuUsed = runningVms.reduce((sum, vm) => sum + vm.vcpu, 0);
    const ramUsedGb = runningVms.reduce((sum, vm) => sum + vm.ram_gb, 0);
    const vcpuCapacity = host.vcpu_capacity;
    const ramCapacity = host.ram_gb;

    const vcpuFree = Math.max(0, vcpuCapacity - vcpuUsed);
    const ramFreeGb = Math.max(0, ramCapacity - ramUsedGb);

    const cpuUtil =
      vcpuCapacity > 0 ? Math.round((vcpuUsed / vcpuCapacity) * 1000) / 10 : 0;
    const ramUtil =
      ramCapacity > 0 ? Math.round((ramUsedGb / ramCapacity) * 1000) / 10 : 0;

    return {
      ...host,
      vcpu_used: vcpuUsed,
      vcpu_free: vcpuFree,
      ram_used_gb: ramUsedGb,
      ram_free_gb: ramFreeGb,
      cpu_utilization_pct: cpuUtil,
      ram_utilization_pct: ramUtil,
      running_vm_count: runningVms.length,
      stopped_vm_count: stoppedVms.length,
      vms: hostVms.map((vm) => ({
        id: vm.id,
        name: vm.name,
        tenant_id: vm.tenant_id,
        tenant_name: includeTenantNames ? tenantMap.get(vm.tenant_id) : undefined,
        vcpu: vm.vcpu,
        ram_gb: vm.ram_gb,
        status: vm.status,
        cpu_load_pct: vm.cpu_load_pct,
        os_image: vm.os_image,
      })),
    };
  });
}

export interface PlacementResult {
  success: boolean;
  host?: HostWithStats;
  wokeHost?: boolean;
  policyUsed: PlacementPolicy;
  reason?: string;
}

/**
 * Place a VM onto a physical host using the active placement policy.
 * - Best-Fit: chooses the feasible host leaving the smallest remaining normalized gap.
 * - First-Fit: chooses the first feasible host in ascending host order.
 *
 * If no powered-on host fits, powered-off hosts are checked so consolidation
 * can safely auto-wake a host when demand returns.
 */
export function selectHostForVm(
  hostsWithStats: HostWithStats[],
  reqVcpu: number,
  reqRamGb: number,
  policy: PlacementPolicy,
  excludeHostId?: string
): PlacementResult {
  const candidates = hostsWithStats.filter((h) => h.id !== excludeHostId);
  const poweredOn = candidates.filter((h) => h.power_state === "on");
  const poweredOff = candidates.filter((h) => h.power_state === "powered_off");

  const choose = (pool: HostWithStats[]): HostWithStats | undefined => {
    const feasible = pool.filter(
      (h) => h.vcpu_free >= reqVcpu && h.ram_free_gb >= reqRamGb
    );
    if (feasible.length === 0) return undefined;

    if (policy === "First-Fit") {
      return [...feasible].sort((a, b) => a.name.localeCompare(b.name))[0];
    }

    // Best-Fit: minimize normalized leftover capacity (CPU + RAM) to reduce fragmentation
    return [...feasible].sort((a, b) => {
      const remA =
        (a.vcpu_free - reqVcpu) / a.vcpu_capacity +
        (a.ram_free_gb - reqRamGb) / a.ram_gb;
      const remB =
        (b.vcpu_free - reqVcpu) / b.vcpu_capacity +
        (b.ram_free_gb - reqRamGb) / b.ram_gb;
      if (Math.abs(remA - remB) > 1e-6) return remA - remB;
      return a.name.localeCompare(b.name);
    })[0];
  };

  const chosenOn = choose(poweredOn);
  if (chosenOn) {
    return { success: true, host: chosenOn, wokeHost: false, policyUsed: policy };
  }

  const chosenOff = choose(poweredOff);
  if (chosenOff) {
    return { success: true, host: chosenOff, wokeHost: true, policyUsed: policy };
  }

  // Exact diagnostic rejection reason (required by Page 1 spec)
  return {
    success: false,
    policyUsed: policy,
    reason: buildExactRejectionReason(candidates, reqVcpu, reqRamGb),
  };
}

export function buildExactRejectionReason(
  hosts: HostWithStats[],
  reqVcpu: number,
  reqRamGb: number
): string {
  if (hosts.length === 0) {
    return "no physical hosts are available in the cluster";
  }

  const maxFreeVcpuHost = [...hosts].sort((a, b) => b.vcpu_free - a.vcpu_free)[0];
  const maxFreeRamHost = [...hosts].sort((a, b) => b.ram_free_gb - a.ram_free_gb)[0];

  const vcpuInsufficient = maxFreeVcpuHost.vcpu_free < reqVcpu;
  const ramInsufficient = maxFreeRamHost.ram_free_gb < reqRamGb;

  if (ramInsufficient && !vcpuInsufficient) {
    return `no host has ${reqRamGb} GB free RAM (highest available: ${maxFreeRamHost.ram_free_gb} GB on ${maxFreeRamHost.name})`;
  }
  if (vcpuInsufficient && !ramInsufficient) {
    return `no host has ${reqVcpu} free vCPU (highest available: ${maxFreeVcpuHost.vcpu_free} vCPU on ${maxFreeVcpuHost.name})`;
  }
  if (vcpuInsufficient && ramInsufficient) {
    return `no host has ${reqVcpu} free vCPU or ${reqRamGb} GB free RAM (max free: ${maxFreeVcpuHost.vcpu_free} vCPU on ${maxFreeVcpuHost.name}, ${maxFreeRamHost.ram_free_gb} GB RAM on ${maxFreeRamHost.name})`;
  }

  return `no single host can fit both ${reqVcpu} vCPU and ${reqRamGb} GB RAM simultaneously (max free: ${maxFreeVcpuHost.vcpu_free} vCPU on ${maxFreeVcpuHost.name}, ${maxFreeRamHost.ram_free_gb} GB RAM on ${maxFreeRamHost.name})`;
}

/**
 * Compute a tenant's bill STRICTLY from the event log.
 * Never uses time since VM creation!
 *
 * Every Running period starts at a `VM_STARTED` event and ends at the next
 * `VM_STOPPED` or `VM_TERMINATED` event (or `nowMs` if still running).
 */
export function computeTenantBillFromEventLog(
  tenant: TenantRecord,
  vms: VmRecord[],
  events: EventLogRecord[],
  nowIso: string = new Date().toISOString()
): TenantBillReport {
  const nowMs = new Date(nowIso).getTime();
  const cpuRate = SYSTEM_CONFIG.BILLING_RATE_VCPU_PER_HOUR;
  const ramRate = SYSTEM_CONFIG.BILLING_RATE_RAM_GB_PER_HOUR;

  const tenantVms = vms.filter((vm) => vm.tenant_id === tenant.id);
  const tenantVmMap = new Map(tenantVms.map((vm) => [vm.id, vm]));

  // Sort events chronologically so periods replay in exact order
  const relevantEvents = events
    .filter(
      (e) =>
        e.tenant_id === tenant.id &&
        e.vm_id !== null &&
        (e.event_type === "VM_STARTED" ||
          e.event_type === "VM_STOPPED" ||
          e.event_type === "VM_TERMINATED")
    )
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  const openPeriodStart = new Map<
    string,
    { startMs: number; startIso: string; vcpu: number; ramGb: number; vmName: string }
  >();
  const periodsByVm = new Map<string, BillingPeriod[]>();
  const allPeriods: BillingPeriod[] = [];

  const pushPeriod = (
    vmId: string,
    vmName: string,
    vcpu: number,
    ramGb: number,
    startMs: number,
    startIso: string,
    endMs: number,
    endIso: string,
    isActive: boolean
  ) => {
    const safeEndMs = Math.max(startMs, endMs);
    const durationHours = (safeEndMs - startMs) / 3_600_000;
    const cpuCost = durationHours * vcpu * cpuRate;
    const ramCost = durationHours * ramGb * ramRate;
    const totalCost = cpuCost + ramCost;

    const period: BillingPeriod = {
      vm_id: vmId,
      vm_name: vmName,
      vcpu,
      ram_gb: ramGb,
      start_time: startIso,
      end_time: endIso,
      is_active: isActive,
      duration_hours: round4(durationHours),
      cpu_cost: round4(cpuCost),
      ram_cost: round4(ramCost),
      total_cost: round4(totalCost),
    };

    allPeriods.push(period);
    const list = periodsByVm.get(vmId) ?? [];
    list.push(period);
    periodsByVm.set(vmId, list);
  };

  for (const ev of relevantEvents) {
    const vmId = ev.vm_id as string;
    const vm = tenantVmMap.get(vmId);
    const vcpu = ev.vcpu ?? vm?.vcpu ?? 0;
    const ramGb = ev.ram_gb ?? vm?.ram_gb ?? 0;
    const vmName = ev.vm_name ?? vm?.name ?? vmId;
    const evMs = new Date(ev.timestamp).getTime();

    if (ev.event_type === "VM_STARTED") {
      // Avoid double-opening if duplicate start event appears
      if (!openPeriodStart.has(vmId)) {
        openPeriodStart.set(vmId, {
          startMs: evMs,
          startIso: ev.timestamp,
          vcpu,
          ramGb,
          vmName,
        });
      }
    } else if (ev.event_type === "VM_STOPPED" || ev.event_type === "VM_TERMINATED") {
      const open = openPeriodStart.get(vmId);
      if (open) {
        pushPeriod(
          vmId,
          open.vmName,
          open.vcpu,
          open.ramGb,
          open.startMs,
          open.startIso,
          evMs,
          ev.timestamp,
          false
        );
        openPeriodStart.delete(vmId);
      }
    }
  }

  // Close any currently active Running periods at `nowIso`
  for (const [vmId, open] of openPeriodStart.entries()) {
    const vm = tenantVmMap.get(vmId);
    if (!vm || vm.status === "Running") {
      pushPeriod(
        vmId,
        open.vmName,
        open.vcpu,
        open.ramGb,
        open.startMs,
        open.startIso,
        nowMs,
        nowIso,
        true
      );
    }
  }

  // Build per-VM billing summaries
  const vmSummaries: VmBillingSummary[] = tenantVms.map((vm) => {
    const periods = periodsByVm.get(vm.id) ?? [];
    const totalHours = periods.reduce((s, p) => s + p.duration_hours, 0);
    const totalVcpuHours = periods.reduce((s, p) => s + p.duration_hours * p.vcpu, 0);
    const totalRamGbHours = periods.reduce((s, p) => s + p.duration_hours * p.ram_gb, 0);
    const cpuCost = periods.reduce((s, p) => s + p.cpu_cost, 0);
    const ramCost = periods.reduce((s, p) => s + p.ram_cost, 0);
    const totalCost = cpuCost + ramCost;

    return {
      vm_id: vm.id,
      vm_name: vm.name,
      status: vm.status,
      vcpu: vm.vcpu,
      ram_gb: vm.ram_gb,
      os_image: vm.os_image,
      total_hours: round4(totalHours),
      total_vcpu_hours: round4(totalVcpuHours),
      total_ram_gb_hours: round4(totalRamGbHours),
      cpu_cost: round2(cpuCost),
      ram_cost: round2(ramCost),
      total_cost: round2(totalCost),
      period_count: periods.length,
      periods: periods.sort(
        (a, b) => new Date(b.start_time).getTime() - new Date(a.start_time).getTime()
      ),
    };
  });

  const totalHours = allPeriods.reduce((s, p) => s + p.duration_hours, 0);
  const totalVcpuHours = allPeriods.reduce((s, p) => s + p.duration_hours * p.vcpu, 0);
  const totalRamGbHours = allPeriods.reduce((s, p) => s + p.duration_hours * p.ram_gb, 0);
  const cpuCost = allPeriods.reduce((s, p) => s + p.cpu_cost, 0);
  const ramCost = allPeriods.reduce((s, p) => s + p.ram_cost, 0);

  return {
    tenant_id: tenant.id,
    tenant_name: tenant.name,
    tenant_email: tenant.email,
    generated_at: nowIso,
    rates: {
      currency: SYSTEM_CONFIG.CURRENCY_SYMBOL,
      vcpu_per_hour: cpuRate,
      ram_gb_per_hour: ramRate,
    },
    calculation_method:
      "Metered strictly from VM_STARTED → VM_STOPPED/VM_TERMINATED Running periods in event_log (never time since creation).",
    totals: {
      total_hours: round4(totalHours),
      total_vcpu_hours: round4(totalVcpuHours),
      total_ram_gb_hours: round4(totalRamGbHours),
      cpu_cost: round2(cpuCost),
      ram_cost: round2(ramCost),
      grand_total: round2(cpuCost + ramCost),
      vm_count: tenantVms.length,
      running_count: tenantVms.filter((v) => v.status === "Running").length,
      period_count: allPeriods.length,
    },
    vms: vmSummaries.sort((a, b) => b.total_cost - a.total_cost),
    periods: allPeriods.sort(
      (a, b) => new Date(b.start_time).getTime() - new Date(a.start_time).getTime()
    ),
  };
}

/**
 * Compute energy savings for a number of powered-off physical hosts.
 */
export function calculateEnergySavings(poweredOffCount: number) {
  const wattsSaved = poweredOffCount * SYSTEM_CONFIG.HOST_IDLE_WATTS;
  const kwhPerMonth = (wattsSaved / 1000) * 24 * 30;
  const co2KgPerMonth = kwhPerMonth * SYSTEM_CONFIG.CO2_KG_PER_KWH;
  const inrSavedPerMonth = kwhPerMonth * SYSTEM_CONFIG.ELECTRICITY_RATE_INR_PER_KWH;

  return {
    watts_saved: Math.round(wattsSaved),
    kwh_per_month: round2(kwhPerMonth),
    co2_kg_per_month: round2(co2KgPerMonth),
    inr_saved_per_month: round2(inrSavedPerMonth),
  };
}

/**
 * Greedy bin-packing consolidation planner.
 * Packs Running VMs onto fewer hosts (evacuating least-utilized hosts first)
 * and marks completely empty hosts (0 running VMs) as `powered_off`.
 */
export function planConsolidation(
  hosts: HostRecord[],
  vms: VmRecord[]
): ConsolidationResult {
  const workingVms = vms.map((v) => ({ ...v }));
  const hostMap = new Map(hosts.map((h) => [h.id, h]));

  const getHostUsage = (hostId: string) => {
    const running = workingVms.filter(
      (v) => v.host_id === hostId && v.status === "Running"
    );
    const vcpu = running.reduce((s, v) => s + v.vcpu, 0);
    const ram = running.reduce((s, v) => s + v.ram_gb, 0);
    const host = hostMap.get(hostId)!;
    return {
      running,
      vcpuUsed: vcpu,
      ramUsed: ram,
      vcpuFree: host.vcpu_capacity - vcpu,
      ramFree: host.ram_gb - ram,
      score: vcpu / host.vcpu_capacity + ram / host.ram_gb,
    };
  };

  const activeHostsBefore = hosts.filter((h) => h.power_state === "on").length;
  const migrations: ConsolidationResult["migrations"] = [];

  // Sort powered-on hosts from least utilized to most utilized
  const sourceOrder = hosts
    .filter((h) => h.power_state === "on")
    .sort((a, b) => getHostUsage(a.id).score - getHostUsage(b.id).score);

  const evacuatedHostIds = new Set<string>();

  for (const srcHost of sourceOrder) {
    const usage = getHostUsage(srcHost.id);
    if (usage.running.length === 0) {
      evacuatedHostIds.add(srcHost.id);
      continue;
    }

    // Try simulating evacuating ALL running VMs from srcHost onto other powered-on non-evacuated hosts
    const snapshotVms = workingVms.map((v) => ({ ...v }));
    const plannedForSrc: ConsolidationResult["migrations"] = [];
    let canEvacuateAll = true;

    // Pack larger VMs first (First-Fit Decreasing heuristic)
    const vmsToMove = [...usage.running].sort(
      (a, b) => b.ram_gb - a.ram_gb || b.vcpu - a.vcpu
    );

    for (const vm of vmsToMove) {
      const targetPool = hosts
        .filter(
          (h) =>
            h.id !== srcHost.id &&
            h.power_state === "on" &&
            !evacuatedHostIds.has(h.id)
        )
        .map((h) => {
          const u = getHostUsage(h.id);
          return { host: h, ...u };
        })
        .filter((t) => t.vcpuFree >= vm.vcpu && t.ramFree >= vm.ram_gb)
        // Prefer fuller targets so remaining hosts pack tightly
        .sort((a, b) => {
          const remA =
            (a.vcpuFree - vm.vcpu) / a.host.vcpu_capacity +
            (a.ramFree - vm.ram_gb) / a.host.ram_gb;
          const remB =
            (b.vcpuFree - vm.vcpu) / b.host.vcpu_capacity +
            (b.ramFree - vm.ram_gb) / b.host.ram_gb;
          return remA - remB;
        });

      if (targetPool.length === 0) {
        canEvacuateAll = false;
        break;
      }

      const target = targetPool[0].host;
      const mutable = workingVms.find((v) => v.id === vm.id)!;
      mutable.host_id = target.id;

      plannedForSrc.push({
        vm_id: vm.id,
        vm_name: vm.name,
        from_host_id: srcHost.id,
        from_host_name: srcHost.name,
        to_host_id: target.id,
        to_host_name: target.name,
        vcpu: vm.vcpu,
        ram_gb: vm.ram_gb,
      });
    }

    if (canEvacuateAll) {
      migrations.push(...plannedForSrc);
      evacuatedHostIds.add(srcHost.id);
    } else {
      // Revert simulated moves for srcHost so we don't churn unnecessarily
      for (let i = 0; i < workingVms.length; i++) {
        workingVms[i].host_id = snapshotVms[i].host_id;
      }
    }
  }

  const poweredOffHosts = hosts
    .filter((h) => h.power_state === "on" && evacuatedHostIds.has(h.id))
    .map((h) => ({ id: h.id, name: h.name }));

  const totalPoweredOff = hosts.filter(
    (h) => h.power_state === "powered_off" || evacuatedHostIds.has(h.id)
  ).length;
  const activeHostsAfter = hosts.length - totalPoweredOff;

  const energySaved = calculateEnergySavings(totalPoweredOff);

  let message: string;
  if (migrations.length === 0 && poweredOffHosts.length === 0) {
    message =
      "Cluster is already optimally consolidated — no additional hosts can be safely powered off.";
  } else if (migrations.length === 0 && poweredOffHosts.length > 0) {
    message = `Powered off ${poweredOffHosts.length} already-idle host(s) (${poweredOffHosts.map((h) => h.name).join(", ")}). Saving ${energySaved.watts_saved} W total across ${totalPoweredOff} idle host(s).`;
  } else {
    message = `Migrated ${migrations.length} VM(s) and powered off ${poweredOffHosts.length} host(s) (${poweredOffHosts.map((h) => h.name).join(", ")}). Saving ${energySaved.watts_saved} W (${energySaved.kwh_per_month} kWh/mo · ₹${energySaved.inr_saved_per_month}/mo).`;
  }

  return {
    migrations,
    powered_off_hosts: poweredOffHosts,
    active_hosts_before: activeHostsBefore,
    active_hosts_after: activeHostsAfter,
    energy_saved: energySaved,
    message,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}
