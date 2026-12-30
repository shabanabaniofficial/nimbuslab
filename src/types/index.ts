import type { PlacementPolicy } from "@/config/system.config";

export type UserRole = "admin" | "tenant";
export type VmStatus = "Running" | "Stopped" | "Terminated";
export type PowerState = "on" | "powered_off";

export type EventType =
  | "VM_CREATED"
  | "VM_STARTED"
  | "VM_STOPPED"
  | "VM_TERMINATED"
  | "VM_MIGRATED"
  | "VM_CREATE_REJECTED"
  | "VM_RESTART_REJECTED"
  | "HOST_POWERED_OFF"
  | "HOST_POWERED_ON"
  | "POLICY_CHANGED"
  | "CONSOLIDATION_RUN"
  | "ASG_SCALED_OUT";

export interface TenantRecord {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  role: UserRole;
  department: string;
  created_at: string;
}

export interface PublicTenant {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  department: string;
  created_at: string;
}

export interface HostRecord {
  id: string;
  name: string;
  zone: string;
  physical_cores: number;
  ram_gb: number;
  vcpu_capacity: number;
  power_state: PowerState;
  created_at: string;
}

export interface HostWithStats extends HostRecord {
  vcpu_used: number;
  vcpu_free: number;
  ram_used_gb: number;
  ram_free_gb: number;
  cpu_utilization_pct: number;
  ram_utilization_pct: number;
  running_vm_count: number;
  stopped_vm_count: number;
  vms: Array<{
    id: string;
    name: string;
    tenant_id: string;
    tenant_name?: string;
    vcpu: number;
    ram_gb: number;
    status: VmStatus;
    cpu_load_pct: number;
    os_image: string;
  }>;
}

export interface VmRecord {
  id: string;
  name: string;
  tenant_id: string;
  host_id: string | null;
  vcpu: number;
  ram_gb: number;
  os_image: string;
  status: VmStatus;
  cpu_load_pct: number;
  asg_id: string | null;
  last_started_at: string | null;
  created_at: string;
  terminated_at: string | null;
}

export interface VmView extends VmRecord {
  tenant_name: string;
  host_name: string;
  os_image_name: string;
}

export interface EventLogRecord {
  id: string;
  event_type: EventType;
  vm_id: string | null;
  vm_name: string | null;
  tenant_id: string | null;
  from_host_id: string | null;
  to_host_id: string | null;
  vcpu: number | null;
  ram_gb: number | null;
  actor: string;
  details: string;
  timestamp: string;
}

export interface UtilizationSnapshot {
  id: string;
  host_id: string;
  vcpu_used: number;
  vcpu_capacity: number;
  ram_used_gb: number;
  ram_capacity_gb: number;
  cpu_pct: number;
  ram_pct: number;
  recorded_at: string;
}

export interface AutoScaleGroup {
  id: string;
  name: string;
  tenant_id: string;
  template_prefix: string;
  vcpu: number;
  ram_gb: number;
  os_image: string;
  cpu_threshold: number;
  min_instances: number;
  max_instances: number;
  enabled: boolean;
  created_at: string;
}

export interface AutoScaleGroupView extends AutoScaleGroup {
  tenant_name: string;
  current_instances: number;
  avg_cpu_pct: number;
  vm_ids: string[];
  should_scale: boolean;
}

export interface BillingPeriod {
  vm_id: string;
  vm_name: string;
  vcpu: number;
  ram_gb: number;
  start_time: string;
  end_time: string;
  is_active: boolean;
  duration_hours: number;
  cpu_cost: number;
  ram_cost: number;
  total_cost: number;
}

export interface VmBillingSummary {
  vm_id: string;
  vm_name: string;
  status: VmStatus;
  vcpu: number;
  ram_gb: number;
  os_image: string;
  total_hours: number;
  total_vcpu_hours: number;
  total_ram_gb_hours: number;
  cpu_cost: number;
  ram_cost: number;
  total_cost: number;
  period_count: number;
  periods: BillingPeriod[];
}

export interface TenantBillReport {
  tenant_id: string;
  tenant_name: string;
  tenant_email: string;
  generated_at: string;
  rates: {
    currency: string;
    vcpu_per_hour: number;
    ram_gb_per_hour: number;
  };
  calculation_method: string;
  totals: {
    total_hours: number;
    total_vcpu_hours: number;
    total_ram_gb_hours: number;
    cpu_cost: number;
    ram_cost: number;
    grand_total: number;
    vm_count: number;
    running_count: number;
    period_count: number;
  };
  vms: VmBillingSummary[];
  periods: BillingPeriod[];
}

export interface ConsolidationResult {
  migrations: Array<{
    vm_id: string;
    vm_name: string;
    from_host_id: string;
    from_host_name: string;
    to_host_id: string;
    to_host_name: string;
    vcpu: number;
    ram_gb: number;
  }>;
  powered_off_hosts: Array<{
    id: string;
    name: string;
  }>;
  active_hosts_before: number;
  active_hosts_after: number;
  energy_saved: {
    watts_saved: number;
    kwh_per_month: number;
    co2_kg_per_month: number;
    inr_saved_per_month: number;
  };
  message: string;
}

export interface PlacementConfig {
  placement_policy: PlacementPolicy;
}

export interface AiVmRecommendation {
  name: string;
  vcpu: number;
  ram_gb: number;
  os_image: string;
  os_image_name: string;
  reasoning: string;
  estimated_cost_per_hour: number;
  source: "huggingface" | "heuristic";
  workload_type: string;
}

export interface SessionPayload {
  tenantId: string;
  name: string;
  email: string;
  role: UserRole;
  exp: number;
}
