import { SYSTEM_CONFIG } from "@/config/system.config";
import { hashPassword } from "@/lib/auth";
import type {
  AutoScaleGroup,
  EventLogRecord,
  HostRecord,
  TenantRecord,
  UtilizationSnapshot,
  VmRecord,
} from "@/types";

export interface SeedDataset {
  settings: Record<string, string>;
  hosts: HostRecord[];
  tenants: TenantRecord[];
  vms: VmRecord[];
  events: EventLogRecord[];
  snapshots: UtilizationSnapshot[];
  autoscaleGroups: AutoScaleGroup[];
}

/**
 * Generates a realistic, deterministic-feel initial dataset for first boot.
 * Demonstrates:
 * - All 4 physical hosts (16 cores, 32 GB RAM, 24 vCPU after 1.5x overcommit)
 * - 1 Admin + 3 isolated ABES Tenant groups
 * - Running & Stopped VMs (including one Stopped VM still assigned to its host)
 * - Multi-period Running intervals in event_log so billing proves it NEVER uses time since creation
 * - 12 hourly utilization snapshots per host for the Heatmap
 * - 1 pre-configured Auto-Scaling Group
 */
export function buildInitialSeedData(): SeedDataset {
  const now = Date.now();
  const hrsAgo = (h: number) => new Date(now - h * 3_600_000).toISOString();

  const hosts: HostRecord[] = SYSTEM_CONFIG.INITIAL_HOSTS.map((h) => ({
    id: h.id,
    name: h.name,
    zone: h.zone,
    physical_cores: SYSTEM_CONFIG.CORES_PER_HOST,
    ram_gb: SYSTEM_CONFIG.RAM_GB_PER_HOST,
    vcpu_capacity: SYSTEM_CONFIG.VCPU_PER_HOST,
    power_state: "on",
    created_at: hrsAgo(72),
  }));

  const tenants: TenantRecord[] = [
    {
      id: "tenant-admin",
      name: "ABES Cloud Admin",
      email: "admin@nimbuslab.edu",
      password_hash: hashPassword("Admin@123"),
      role: "admin",
      department: "CSE Computer Centre",
      created_at: hrsAgo(72),
    },
    {
      id: "tenant-cse-lab1",
      name: "CSE Python Lab",
      email: "cse-lab1@abes.edu",
      password_hash: hashPassword("Tenant@123"),
      role: "tenant",
      department: "CSE Section 1",
      created_at: hrsAgo(60),
    },
    {
      id: "tenant-aiml-team",
      name: "AIML Project Group",
      email: "aiml-team@abes.edu",
      password_hash: hashPassword("Tenant@123"),
      role: "tenant",
      department: "CSE AIML",
      created_at: hrsAgo(54),
    },
    {
      id: "tenant-ds-club",
      name: "Data Science Club",
      email: "ds-club@abes.edu",
      password_hash: hashPassword("Tenant@123"),
      role: "tenant",
      department: "CSE DS",
      created_at: hrsAgo(48),
    },
  ];

  const asgId = "asg-python-lab";

  const vms: VmRecord[] = [
    {
      id: "vm-py-01",
      name: "py-lab-node-01",
      tenant_id: "tenant-cse-lab1",
      host_id: "host-1",
      vcpu: 4,
      ram_gb: 8,
      os_image: "ubuntu-python-ml",
      status: "Running",
      cpu_load_pct: 68,
      asg_id: asgId,
      last_started_at: hrsAgo(3),
      created_at: hrsAgo(20),
      terminated_at: null,
    },
    {
      id: "vm-py-02",
      name: "py-jupyter-sandbox",
      tenant_id: "tenant-cse-lab1",
      host_id: "host-2",
      vcpu: 2,
      ram_gb: 4,
      os_image: "debian-12",
      status: "Stopped",
      cpu_load_pct: 0,
      asg_id: null,
      last_started_at: null,
      created_at: hrsAgo(18),
      terminated_at: null,
    },
    {
      id: "vm-aiml-01",
      name: "ml-trainer-cpu",
      tenant_id: "tenant-aiml-team",
      host_id: "host-1",
      vcpu: 8,
      ram_gb: 16,
      os_image: "ubuntu-python-ml",
      status: "Running",
      cpu_load_pct: 74,
      asg_id: null,
      last_started_at: hrsAgo(5),
      created_at: hrsAgo(16),
      terminated_at: null,
    },
    {
      id: "vm-aiml-02",
      name: "redis-feature-cache",
      tenant_id: "tenant-aiml-team",
      host_id: "host-2",
      vcpu: 2,
      ram_gb: 4,
      os_image: "alpine-3.20",
      status: "Running",
      cpu_load_pct: 28,
      asg_id: null,
      last_started_at: hrsAgo(9),
      created_at: hrsAgo(12),
      terminated_at: null,
    },
    {
      id: "vm-ds-01",
      name: "ds-analytics-api",
      tenant_id: "tenant-ds-club",
      host_id: "host-3",
      vcpu: 4,
      ram_gb: 8,
      os_image: "rocky-9",
      status: "Running",
      cpu_load_pct: 46,
      asg_id: null,
      last_started_at: hrsAgo(6),
      created_at: hrsAgo(10),
      terminated_at: null,
    },
  ];

  // Notice: vm-py-01 ran [20h→14h ago] (6h), was STOPPED for 11h, and restarted [3h ago→now]
  // So it's billed for 9h total, NOT 20h since creation!
  const events: EventLogRecord[] = [
    {
      id: "ev-01",
      event_type: "VM_CREATED",
      vm_id: "vm-py-01",
      vm_name: "py-lab-node-01",
      tenant_id: "tenant-cse-lab1",
      from_host_id: null,
      to_host_id: "host-1",
      vcpu: 4,
      ram_gb: 8,
      actor: "cse-lab1@abes.edu",
      details: "Placed on node-01 via Best-Fit (4 vCPU, 8 GB RAM, Ubuntu 24.04 Python & ML Lab)",
      timestamp: hrsAgo(20),
    },
    {
      id: "ev-02",
      event_type: "VM_STARTED",
      vm_id: "vm-py-01",
      vm_name: "py-lab-node-01",
      tenant_id: "tenant-cse-lab1",
      from_host_id: null,
      to_host_id: "host-1",
      vcpu: 4,
      ram_gb: 8,
      actor: "cse-lab1@abes.edu",
      details: "VM started on node-01 (metering clock started)",
      timestamp: hrsAgo(20),
    },
    {
      id: "ev-03",
      event_type: "VM_CREATED",
      vm_id: "vm-py-02",
      vm_name: "py-jupyter-sandbox",
      tenant_id: "tenant-cse-lab1",
      from_host_id: null,
      to_host_id: "host-2",
      vcpu: 2,
      ram_gb: 4,
      actor: "cse-lab1@abes.edu",
      details: "Placed on node-02 via Best-Fit (2 vCPU, 4 GB RAM, Debian 12 Bookworm)",
      timestamp: hrsAgo(18),
    },
    {
      id: "ev-04",
      event_type: "VM_STARTED",
      vm_id: "vm-py-02",
      vm_name: "py-jupyter-sandbox",
      tenant_id: "tenant-cse-lab1",
      from_host_id: null,
      to_host_id: "host-2",
      vcpu: 2,
      ram_gb: 4,
      actor: "cse-lab1@abes.edu",
      details: "VM started on node-02 (metering clock started)",
      timestamp: hrsAgo(18),
    },
    {
      id: "ev-05",
      event_type: "VM_CREATED",
      vm_id: "vm-aiml-01",
      vm_name: "ml-trainer-cpu",
      tenant_id: "tenant-aiml-team",
      from_host_id: null,
      to_host_id: "host-1",
      vcpu: 8,
      ram_gb: 16,
      actor: "aiml-team@abes.edu",
      details: "Placed on node-01 via Best-Fit (8 vCPU, 16 GB RAM, Ubuntu 24.04 Python & ML Lab)",
      timestamp: hrsAgo(16),
    },
    {
      id: "ev-06",
      event_type: "VM_STARTED",
      vm_id: "vm-aiml-01",
      vm_name: "ml-trainer-cpu",
      tenant_id: "tenant-aiml-team",
      from_host_id: null,
      to_host_id: "host-1",
      vcpu: 8,
      ram_gb: 16,
      actor: "aiml-team@abes.edu",
      details: "VM started on node-01 (metering clock started)",
      timestamp: hrsAgo(16),
    },
    {
      id: "ev-07",
      event_type: "VM_STOPPED",
      vm_id: "vm-py-01",
      vm_name: "py-lab-node-01",
      tenant_id: "tenant-cse-lab1",
      from_host_id: "host-1",
      to_host_id: "host-1",
      vcpu: 4,
      ram_gb: 8,
      actor: "cse-lab1@abes.edu",
      details: "VM stopped after lab session (freed 4 vCPU, 8 GB RAM; retained on node-01)",
      timestamp: hrsAgo(14),
    },
    {
      id: "ev-08",
      event_type: "VM_STOPPED",
      vm_id: "vm-aiml-01",
      vm_name: "ml-trainer-cpu",
      tenant_id: "tenant-aiml-team",
      from_host_id: "host-1",
      to_host_id: "host-1",
      vcpu: 8,
      ram_gb: 16,
      actor: "aiml-team@abes.edu",
      details: "VM paused overnight (freed 8 vCPU, 16 GB RAM; retained on node-01)",
      timestamp: hrsAgo(13),
    },
    {
      id: "ev-09",
      event_type: "VM_STOPPED",
      vm_id: "vm-py-02",
      vm_name: "py-jupyter-sandbox",
      tenant_id: "tenant-cse-lab1",
      from_host_id: "host-2",
      to_host_id: "host-2",
      vcpu: 2,
      ram_gb: 4,
      actor: "cse-lab1@abes.edu",
      details: "VM stopped (freed 2 vCPU, 4 GB RAM; retained on node-02)",
      timestamp: hrsAgo(12),
    },
    {
      id: "ev-10",
      event_type: "VM_CREATED",
      vm_id: "vm-aiml-02",
      vm_name: "redis-feature-cache",
      tenant_id: "tenant-aiml-team",
      from_host_id: null,
      to_host_id: "host-2",
      vcpu: 2,
      ram_gb: 4,
      actor: "aiml-team@abes.edu",
      details: "Placed on node-02 via Best-Fit (2 vCPU, 4 GB RAM, Alpine Linux 3.20)",
      timestamp: hrsAgo(9),
    },
    {
      id: "ev-11",
      event_type: "VM_STARTED",
      vm_id: "vm-aiml-02",
      vm_name: "redis-feature-cache",
      tenant_id: "tenant-aiml-team",
      from_host_id: null,
      to_host_id: "host-2",
      vcpu: 2,
      ram_gb: 4,
      actor: "aiml-team@abes.edu",
      details: "VM started on node-02 (metering clock started)",
      timestamp: hrsAgo(9),
    },
    {
      id: "ev-12",
      event_type: "VM_CREATED",
      vm_id: "vm-ds-01",
      vm_name: "ds-analytics-api",
      tenant_id: "tenant-ds-club",
      from_host_id: null,
      to_host_id: "host-3",
      vcpu: 4,
      ram_gb: 8,
      actor: "ds-club@abes.edu",
      details: "Placed on node-03 via Best-Fit (4 vCPU, 8 GB RAM, Rocky Linux 9)",
      timestamp: hrsAgo(6),
    },
    {
      id: "ev-13",
      event_type: "VM_STARTED",
      vm_id: "vm-ds-01",
      vm_name: "ds-analytics-api",
      tenant_id: "tenant-ds-club",
      from_host_id: null,
      to_host_id: "host-3",
      vcpu: 4,
      ram_gb: 8,
      actor: "ds-club@abes.edu",
      details: "VM started on node-03 (metering clock started)",
      timestamp: hrsAgo(6),
    },
    {
      id: "ev-14",
      event_type: "VM_STARTED",
      vm_id: "vm-aiml-01",
      vm_name: "ml-trainer-cpu",
      tenant_id: "tenant-aiml-team",
      from_host_id: "host-1",
      to_host_id: "host-1",
      vcpu: 8,
      ram_gb: 16,
      actor: "aiml-team@abes.edu",
      details: "VM restarted on node-01 (metering clock resumed)",
      timestamp: hrsAgo(5),
    },
    {
      id: "ev-15",
      event_type: "VM_STARTED",
      vm_id: "vm-py-01",
      vm_name: "py-lab-node-01",
      tenant_id: "tenant-cse-lab1",
      from_host_id: "host-1",
      to_host_id: "host-1",
      vcpu: 4,
      ram_gb: 8,
      actor: "cse-lab1@abes.edu",
      details: "VM restarted on node-01 for afternoon batch (metering clock resumed)",
      timestamp: hrsAgo(3),
    },
  ];

  // 12 hourly utilization snapshots per host for the Heatmap
  const patterns: Record<string, Array<[number, number]>> = {
    "host-1": [
      [4, 8], [4, 8], [12, 24], [12, 24], [8, 16], [4, 8],
      [2, 4], [8, 16], [8, 16], [12, 24], [12, 24], [12, 24],
    ],
    "host-2": [
      [2, 4], [2, 4], [2, 4], [0, 0], [2, 4], [2, 4],
      [2, 4], [2, 4], [2, 4], [2, 4], [2, 4], [2, 4],
    ],
    "host-3": [
      [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [4, 8],
      [4, 8], [4, 8], [4, 8], [4, 8], [4, 8], [4, 8],
    ],
    "host-4": [
      [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0],
      [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0],
    ],
  };

  const snapshots: UtilizationSnapshot[] = [];
  for (const h of hosts) {
    const series = patterns[h.id] ?? [];
    for (let i = 0; i < series.length; i++) {
      const [vcpuUsed, ramUsed] = series[i];
      const hoursBack = series.length - 1 - i;
      snapshots.push({
        id: `snap-${h.id}-${i}`,
        host_id: h.id,
        vcpu_used: vcpuUsed,
        vcpu_capacity: h.vcpu_capacity,
        ram_used_gb: ramUsed,
        ram_capacity_gb: h.ram_gb,
        cpu_pct: Math.round((vcpuUsed / h.vcpu_capacity) * 1000) / 10,
        ram_pct: Math.round((ramUsed / h.ram_gb) * 1000) / 10,
        recorded_at: hrsAgo(hoursBack),
      });
    }
  }

  const autoscaleGroups: AutoScaleGroup[] = [
    {
      id: asgId,
      name: "Python-Lab-ASG",
      tenant_id: "tenant-cse-lab1",
      template_prefix: "py-lab-node",
      vcpu: 2,
      ram_gb: 4,
      os_image: "ubuntu-python-ml",
      cpu_threshold: 75,
      min_instances: 1,
      max_instances: 4,
      enabled: true,
      created_at: hrsAgo(20),
    },
  ];

  return {
    settings: {
      placement_policy: SYSTEM_CONFIG.DEFAULT_PLACEMENT_POLICY,
    },
    hosts,
    tenants,
    vms,
    events,
    snapshots,
    autoscaleGroups,
  };
}
