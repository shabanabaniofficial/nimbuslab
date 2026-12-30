"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Cloud,
  LayoutDashboard,
  Server,
  HardDrive,
  ReceiptIndianRupee,
  Zap,
  ScrollText,
  Sparkles,
  Code2,
  Plus,
  Play,
  Square,
  Trash2,
  ArrowLeftRight,
  Leaf,
  LogOut,
  RefreshCw,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Info,
  Menu,
  X,
  Database,
  Shield,
} from "lucide-react";
import type { OsImageSpec, PlacementPolicy } from "@/config/system.config";
import type {
  AutoScaleGroupView,
  ConsolidationResult,
  EventLogRecord,
  HostWithStats,
  PublicTenant,
  TenantBillReport,
  VmView,
} from "@/types";
import HostCard from "@/components/HostCard";
import LaunchVmModal from "@/components/LaunchVmModal";
import MigrateVmModal from "@/components/MigrateVmModal";
import HeatmapPanel from "@/components/HeatmapPanel";
import BillingPanel from "@/components/BillingPanel";
import AutoScalePanel from "@/components/AutoScalePanel";
import { formatDateTime } from "@/lib/format";

interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: "admin" | "tenant";
  department: string;
}

interface SystemConfigResponse {
  appName: string;
  physicalHosts: number;
  coresPerHost: number;
  ramGbPerHost: number;
  cpuOvercommit: number;
  vcpuPerHost: number;
  billingRateVcpuPerHour: number;
  billingRateRamGbPerHour: number;
  activePlacementPolicy: PlacementPolicy;
  storageMode: string;
  osImages: OsImageSpec[];
}

interface EnrichedEvent extends EventLogRecord {
  from_host_name: string | null;
  to_host_name: string | null;
  tenant_name: string;
}

type TabId =
  | "overview"
  | "vms"
  | "hosts"
  | "billing"
  | "autoscale"
  | "events"
  | "ai"
  | "api";

export default function NimbusConsole({
  user,
  onLogout,
}: {
  user: AuthUser;
  onLogout: () => void;
}) {
  const isAdmin = user.role === "admin";
  const [tab, setTab] = useState<TabId>("overview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [config, setConfig] = useState<SystemConfigResponse | null>(null);
  const [hosts, setHosts] = useState<HostWithStats[]>([]);
  const [policy, setPolicy] = useState<PlacementPolicy>("Best-Fit");
  const [vms, setVms] = useState<VmView[]>([]);
  const [tenants, setTenants] = useState<PublicTenant[]>([]);
  const [events, setEvents] = useState<EnrichedEvent[]>([]);
  const [heatmapHosts, setHeatmapHosts] = useState([]);
  const [asgGroups, setAsgGroups] = useState<AutoScaleGroupView[]>([]);
  const [billTenantId, setBillTenantId] = useState<string>(
    isAdmin ? "tenant-cse-lab1" : user.id
  );
  const [bill, setBill] = useState<TenantBillReport | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [launchOpen, setLaunchOpen] = useState(false);
  const [migrateVm, setMigrateVm] = useState<VmView | null>(null);
  const [consolidating, setConsolidating] = useState(false);
  const [lastConsolidation, setLastConsolidation] =
    useState<ConsolidationResult | null>(null);
  const [busyVmId, setBusyVmId] = useState<string | null>(null);

  const [toast, setToast] = useState<{
    type: "success" | "error" | "info";
    msg: string;
  } | null>(null);

  // AI standalone tab state
  const [aiQuery, setAiQuery] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiResult, setAiResult] = useState<{
    name: string;
    vcpu: number;
    ram_gb: number;
    os_image: string;
    os_image_name: string;
    workload_type: string;
    reasoning: string;
    estimated_cost_per_hour: number;
    source: string;
  } | null>(null);

  const showToast = useCallback(
    (type: "success" | "error" | "info", msg: string) => {
      setToast({ type, msg });
      setTimeout(() => {
        setToast((cur) => (cur?.msg === msg ? null : cur));
      }, 6500);
    },
    []
  );

  const fetchAll = useCallback(async () => {
    try {
      const [cfgRes, hostRes, vmRes, tenRes, evRes, heatRes, asgRes] =
        await Promise.all([
          fetch("/api/config"),
          fetch("/api/hosts"),
          fetch("/api/vms"),
          fetch("/api/tenants"),
          fetch("/api/events?limit=120"),
          fetch("/api/hosts/heatmap"),
          fetch("/api/autoscale"),
        ]);

      if (cfgRes.ok) {
        const c = await cfgRes.json();
        setConfig(c);
        setPolicy(c.activePlacementPolicy);
      }
      if (hostRes.ok) {
        const h = await hostRes.json();
        setHosts(h.hosts || []);
        setPolicy(h.placement_policy || "Best-Fit");
      }
      if (vmRes.ok) {
        const v = await vmRes.json();
        setVms(v.vms || []);
      }
      if (tenRes.ok) {
        const t = await tenRes.json();
        const list = t.tenants || [];
        setTenants(list);
        if (isAdmin && !list.some((x: PublicTenant) => x.id === billTenantId)) {
          const firstTenant = list.find((x: PublicTenant) => x.role === "tenant") || list[0];
          if (firstTenant) setBillTenantId(firstTenant.id);
        }
      }
      if (evRes.ok) {
        const e = await evRes.json();
        setEvents(e.events || []);
      }
      if (heatRes.ok) {
        const hm = await heatRes.json();
        setHeatmapHosts(hm.hosts || []);
      }
      if (asgRes.ok) {
        const a = await asgRes.json();
        setAsgGroups(a.groups || []);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isAdmin, billTenantId]);

  const fetchBill = useCallback(async (tenantId: string) => {
    if (!tenantId) return;
    const res = await fetch(`/api/tenants/${tenantId}/bill`);
    if (res.ok) {
      setBill(await res.json());
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  useEffect(() => {
    fetchBill(isAdmin ? billTenantId : user.id);
  }, [fetchBill, isAdmin, billTenantId, user.id, vms.length, events.length]);

  async function handleRefresh() {
    setRefreshing(true);
    await fetchAll();
    await fetchBill(isAdmin ? billTenantId : user.id);
  }

  async function handlePolicySwitch(next: PlacementPolicy) {
    if (!isAdmin || next === policy) return;
    const res = await fetch("/api/config", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ placement_policy: next }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast("error", data.error || "Could not switch policy.");
      return;
    }
    setPolicy(next);
    showToast("success", `Placement policy switched to ${next}.`);
    await fetchAll();
  }

  async function handleVmAction(vm: VmView, action: "start" | "stop" | "terminate") {
    setBusyVmId(vm.id);
    try {
      const res = await fetch(`/api/vms/${vm.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("error", data.error || `Could not ${action} VM.`);
        return;
      }
      showToast("success", data.message || `Action "${action}" succeeded.`);
      await fetchAll();
    } finally {
      setBusyVmId(null);
    }
  }

  async function handleConsolidate() {
    setConsolidating(true);
    try {
      const res = await fetch("/api/hosts/consolidate", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        showToast("error", data.error || "Consolidation failed.");
        return;
      }
      setLastConsolidation(data);
      showToast("success", data.message);
      await fetchAll();
    } finally {
      setConsolidating(false);
    }
  }

  async function runAiAdvisor(promptText: string) {
    setAiBusy(true);
    try {
      const res = await fetch("/api/ai/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: promptText }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("error", data.error || "AI advisor failed.");
        return;
      }
      setAiResult(data);
    } finally {
      setAiBusy(false);
    }
  }

  const totalVcpuCap = hosts.reduce((s, h) => s + h.vcpu_capacity, 0);
  const totalVcpuUsed = hosts.reduce((s, h) => s + h.vcpu_used, 0);
  const totalRamCap = hosts.reduce((s, h) => s + h.ram_gb, 0);
  const totalRamUsed = hosts.reduce((s, h) => s + h.ram_used_gb, 0);
  const activeHostsCount = hosts.filter((h) => h.power_state === "on").length;
  const runningVmCount = vms.filter((v) => v.status === "Running").length;
  const stoppedVmCount = vms.filter((v) => v.status === "Stopped").length;

  const navItems: Array<{ id: TabId; label: string; icon: typeof Cloud }> = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "vms", label: "Virtual Machines", icon: HardDrive },
    { id: "hosts", label: "Hosts & Heatmap", icon: Server },
    { id: "billing", label: "Billing & Metering", icon: ReceiptIndianRupee },
    { id: "autoscale", label: "Auto-Scaling", icon: Zap },
    { id: "events", label: "Event Log", icon: ScrollText },
    { id: "ai", label: "AI VM Advisor", icon: Sparkles },
    { id: "api", label: "REST API Docs", icon: Code2 },
  ];

  const eventBadgeColor = (type: string) => {
    if (type.includes("REJECTED")) return "bg-rose-50 text-rose-700 border-rose-200";
    if (type === "VM_MIGRATED") return "bg-indigo-50 text-indigo-700 border-indigo-200";
    if (type === "ASG_SCALED_OUT") return "bg-amber-50 text-amber-800 border-amber-200";
    if (type.includes("POWERED_OFF") || type === "CONSOLIDATION_RUN")
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    if (type === "VM_STARTED" || type === "VM_CREATED")
      return "bg-blue-50 text-blue-700 border-blue-200";
    if (type === "VM_STOPPED") return "bg-amber-50 text-amber-700 border-amber-200";
    return "bg-slate-100 text-slate-700 border-slate-200";
  };

  return (
    <div className="min-h-screen flex bg-slate-100 text-slate-900">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:flex w-64 flex-col bg-slate-900 text-slate-200 shrink-0 sticky top-0 h-screen">
        <div className="px-5 py-5 border-b border-slate-800 flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center shadow-lg shadow-blue-600/30">
            <Cloud className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="font-bold text-white tracking-tight leading-none">
              NimbusLab
            </div>
            <div className="text-[10px] text-slate-400 mt-1 font-medium">
              Mini IaaS Console · P1
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                  active
                    ? "bg-blue-600 text-white shadow-sm"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <item.icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Storage mode pill */}
        <div className="px-4 py-3 border-t border-slate-800 text-[11px] text-slate-400 space-y-2">
          <div className="flex items-center gap-2">
            <Database className="w-3.5 h-3.5 text-emerald-400" />
            <span>
              Storage:{" "}
              <span className="text-slate-200 font-semibold">
                {config?.storageMode === "postgres"
                  ? "Cloud Postgres"
                  : config?.storageMode === "local-file"
                    ? "Local File (Dev)"
                    : "Unconfigured"}
              </span>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Shield className="w-3.5 h-3.5 text-sky-400" />
            <span className="truncate">
              Mode:{" "}
              <span className="text-slate-200 font-semibold uppercase">
                {user.role}
              </span>
            </span>
          </div>
        </div>

        {/* User Footer */}
        <div className="p-4 border-t border-slate-800 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-bold text-white truncate">{user.name}</div>
            <div className="text-[11px] text-slate-400 truncate">{user.email}</div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            title="Sign out"
            className="p-2 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 bg-slate-900 text-slate-200 flex flex-col z-10 h-full">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <span className="font-bold text-white">NimbusLab</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium ${
                    tab === item.id
                      ? "bg-blue-600 text-white"
                      : "text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  <item.icon className="w-4 h-4" />
                  {item.label}
                </button>
              ))}
            </nav>
            <div className="p-4 border-t border-slate-800">
              <button
                type="button"
                onClick={onLogout}
                className="w-full py-2 rounded-lg bg-slate-800 text-xs font-semibold text-white flex items-center justify-center gap-2"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out ({user.name})
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-4 lg:px-7 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-lg border border-slate-200 text-slate-600"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-base font-bold text-slate-900 leading-tight">
                {navItems.find((i) => i.id === tab)?.label}
              </h1>
              <p className="text-[11px] text-slate-500">
                {isAdmin
                  ? "Administrator View — Full visibility across all tenants & 4 hosts"
                  : `Tenant Workspace (${user.name}) — Strictly isolated view`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Placement policy toggle (admin interactive, tenant read-only) */}
            <div className="inline-flex items-center bg-slate-100 rounded-lg p-0.5 border border-slate-200">
              {(["Best-Fit", "First-Fit"] as PlacementPolicy[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  disabled={!isAdmin}
                  onClick={() => handlePolicySwitch(p)}
                  title={
                    isAdmin
                      ? `Switch scheduler placement policy to ${p}`
                      : "Only admins can switch placement policy"
                  }
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition ${
                    policy === p
                      ? "bg-white text-blue-700 shadow-sm"
                      : "text-slate-500 hover:text-slate-700 disabled:cursor-default"
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>

            {isAdmin && (
              <button
                type="button"
                disabled={consolidating}
                onClick={handleConsolidate}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 text-white text-xs font-bold shadow-sm"
              >
                {consolidating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Leaf className="w-3.5 h-3.5" />
                )}
                Consolidate
              </button>
            )}

            <button
              type="button"
              onClick={handleRefresh}
              title="Refresh cluster state"
              className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600"
            >
              <RefreshCw
                className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`}
              />
            </button>

            <button
              type="button"
              onClick={() => setLaunchOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm"
            >
              <Plus className="w-4 h-4" />
              Create VM
            </button>
          </div>
        </header>

        {/* Toast Banner */}
        {toast && (
          <div className="px-4 lg:px-7 pt-4">
            <div
              className={`rounded-xl border px-4 py-3 text-sm flex items-start justify-between gap-3 shadow-sm ${
                toast.type === "success"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                  : toast.type === "error"
                    ? "bg-rose-50 border-rose-200 text-rose-900"
                    : "bg-blue-50 border-blue-200 text-blue-900"
              }`}
            >
              <div className="flex items-start gap-2">
                {toast.type === "success" ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                ) : toast.type === "error" ? (
                  <AlertCircle className="w-4 h-4 text-rose-600 mt-0.5 shrink-0" />
                ) : (
                  <Info className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                )}
                <span className="font-medium">{toast.msg}</span>
              </div>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="opacity-60 hover:opacity-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Main Workspace Body */}
        <main className="p-4 lg:p-7 space-y-6 flex-1">
          {loading ? (
            <div className="flex items-center justify-center py-24 text-slate-500 gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
              <span className="text-sm font-medium">Loading NimbusLab cluster…</span>
            </div>
          ) : (
            <>
              {/* Consolidation Energy Savings Banner */}
              {lastConsolidation && (tab === "overview" || tab === "hosts") && (
                <div className="rounded-xl bg-gradient-to-r from-emerald-600 to-teal-700 text-white p-4 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                      <Leaf className="w-5 h-5 text-emerald-200" />
                    </div>
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wider text-emerald-100">
                        Green Consolidation Result
                      </div>
                      <div className="text-sm font-semibold mt-0.5">
                        {lastConsolidation.message}
                      </div>
                      <div className="text-xs text-emerald-100/90 mt-1">
                        Active hosts: {lastConsolidation.active_hosts_before} →{" "}
                        {lastConsolidation.active_hosts_after} · Migrations:{" "}
                        {lastConsolidation.migrations.length}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 shrink-0">
                    <div className="text-center bg-white/15 rounded-lg px-3 py-1.5">
                      <div className="text-lg font-mono font-bold">
                        {lastConsolidation.energy_saved.watts_saved} W
                      </div>
                      <div className="text-[10px] text-emerald-100">Saved Now</div>
                    </div>
                    <div className="text-center bg-white/15 rounded-lg px-3 py-1.5">
                      <div className="text-lg font-mono font-bold">
                        {lastConsolidation.energy_saved.co2_kg_per_month} kg
                      </div>
                      <div className="text-[10px] text-emerald-100">CO₂ / month</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setLastConsolidation(null)}
                      className="text-white/70 hover:text-white"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {/* OVERVIEW TAB */}
              {tab === "overview" && (
                <div className="space-y-6">
                  {/* KPI cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                    <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
                      <div className="text-xs font-semibold text-slate-500">
                        Physical Host Pool
                      </div>
                      <div className="text-2xl font-bold font-mono text-slate-900 mt-1">
                        {activeHostsCount} / {hosts.length}{" "}
                        <span className="text-xs font-sans font-semibold text-emerald-600">
                          ON
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1">
                        {hosts.length * (config?.coresPerHost ?? 16)} physical cores total
                      </div>
                    </div>

                    <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
                      <div className="text-xs font-semibold text-slate-500">
                        Cluster vCPU (1.5× overcommit)
                      </div>
                      <div className="text-2xl font-bold font-mono text-slate-900 mt-1">
                        {totalVcpuUsed} / {totalVcpuCap}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1">
                        {totalVcpuCap - totalVcpuUsed} vCPU free across pool
                      </div>
                    </div>

                    <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
                      <div className="text-xs font-semibold text-slate-500">
                        Cluster RAM (no overcommit)
                      </div>
                      <div className="text-2xl font-bold font-mono text-slate-900 mt-1">
                        {totalRamUsed} / {totalRamCap} GB
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1">
                        {totalRamCap - totalRamUsed} GB strictly available
                      </div>
                    </div>

                    <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
                      <div className="text-xs font-semibold text-slate-500">
                        {isAdmin ? "Total VMs (All Tenants)" : "Your Virtual Machines"}
                      </div>
                      <div className="text-2xl font-bold font-mono text-slate-900 mt-1">
                        {runningVmCount}{" "}
                        <span className="text-xs font-sans font-semibold text-emerald-600">
                          running
                        </span>{" "}
                        <span className="text-sm font-sans font-normal text-slate-400">
                          · {stoppedVmCount} stopped
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1">
                        Policy: <strong className="text-blue-700">{policy}</strong>
                      </div>
                    </div>
                  </div>

                  {/* Host Grid */}
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <h2 className="text-sm font-bold text-slate-800 uppercase tracking-wider">
                        Physical Host Dashboard (4 Servers)
                      </h2>
                      <span className="text-[11px] text-slate-500">
                        Solid green = Running · Dashed amber = Stopped (resources freed)
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {hosts.map((host) => (
                        <HostCard
                          key={host.id}
                          host={host}
                          isAdmin={isAdmin}
                          onMigrateClick={(vmId) => {
                            const found = vms.find((v) => v.id === vmId);
                            if (found) setMigrateVm(found);
                          }}
                        />
                      ))}
                    </div>
                  </div>

                  {/* Recent events preview */}
                  <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900">
                        Recent Event Log
                      </h3>
                      <button
                        type="button"
                        onClick={() => setTab("events")}
                        className="text-xs font-semibold text-blue-600 hover:text-blue-700"
                      >
                        View all →
                      </button>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {events.slice(0, 6).map((ev) => (
                        <div
                          key={ev.id}
                          className="px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-md border shrink-0 font-mono ${eventBadgeColor(ev.event_type)}`}
                            >
                              {ev.event_type}
                            </span>
                            <span className="text-slate-700 truncate">{ev.details}</span>
                          </div>
                          <span className="text-[11px] font-mono text-slate-400 shrink-0">
                            {formatDateTime(ev.timestamp)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* VIRTUAL MACHINES TAB */}
              {tab === "vms" && (
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">
                        {isAdmin ? "All Virtual Machines" : `${user.name} — Virtual Machines`}
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Stopped VMs free CPU & RAM while staying pinned to their host; auto-migrated if full at restart.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setLaunchOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Launch VM
                    </button>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="text-left px-5 py-3">VM Name</th>
                          <th className="text-left px-3 py-3">Tenant</th>
                          <th className="text-left px-3 py-3">Host</th>
                          <th className="text-left px-3 py-3">Resources</th>
                          <th className="text-left px-3 py-3">OS Image</th>
                          <th className="text-left px-3 py-3">Status</th>
                          <th className="text-right px-5 py-3">Lifecycle Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {vms.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="text-center py-10 text-slate-400">
                              No virtual machines yet. Click &ldquo;Create VM&rdquo; to launch one.
                            </td>
                          </tr>
                        ) : (
                          vms.map((vm) => (
                            <tr key={vm.id} className="hover:bg-slate-50/70">
                              <td className="px-5 py-3">
                                <div className="font-mono font-bold text-slate-900">
                                  {vm.name}
                                </div>
                                <div className="text-[10px] font-mono text-slate-400">
                                  {vm.id}
                                </div>
                              </td>
                              <td className="px-3 py-3 text-xs text-slate-700">
                                {vm.tenant_name}
                              </td>
                              <td className="px-3 py-3 font-mono text-xs font-semibold text-slate-700">
                                {vm.host_name}
                              </td>
                              <td className="px-3 py-3 font-mono text-xs text-slate-700">
                                {vm.vcpu} vCPU · {vm.ram_gb} GB
                              </td>
                              <td className="px-3 py-3 text-xs text-slate-600">
                                {vm.os_image_name}
                              </td>
                              <td className="px-3 py-3">
                                <span
                                  className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                                    vm.status === "Running"
                                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                      : vm.status === "Stopped"
                                        ? "bg-amber-50 text-amber-700 border border-amber-200"
                                        : "bg-slate-100 text-slate-500 border border-slate-200"
                                  }`}
                                >
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full ${
                                      vm.status === "Running"
                                        ? "bg-emerald-500"
                                        : vm.status === "Stopped"
                                          ? "bg-amber-500"
                                          : "bg-slate-400"
                                    }`}
                                  />
                                  {vm.status}
                                </span>
                              </td>
                              <td className="px-5 py-3">
                                <div className="flex items-center justify-end gap-1.5">
                                  {vm.status === "Stopped" && (
                                    <button
                                      type="button"
                                      disabled={busyVmId === vm.id}
                                      onClick={() => handleVmAction(vm, "start")}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-semibold"
                                    >
                                      <Play className="w-3 h-3" />
                                      Start
                                    </button>
                                  )}
                                  {vm.status === "Running" && (
                                    <button
                                      type="button"
                                      disabled={busyVmId === vm.id}
                                      onClick={() => handleVmAction(vm, "stop")}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold"
                                    >
                                      <Square className="w-3 h-3" />
                                      Stop
                                    </button>
                                  )}
                                  {isAdmin && vm.status === "Running" && (
                                    <button
                                      type="button"
                                      onClick={() => setMigrateVm(vm)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-semibold"
                                    >
                                      <ArrowLeftRight className="w-3 h-3" />
                                      Migrate
                                    </button>
                                  )}
                                  {vm.status !== "Terminated" && (
                                    <button
                                      type="button"
                                      disabled={busyVmId === vm.id}
                                      onClick={() => handleVmAction(vm, "terminate")}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      Terminate
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* HOSTS & HEATMAP TAB */}
              {tab === "hosts" && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {hosts.map((host) => (
                      <HostCard
                        key={host.id}
                        host={host}
                        isAdmin={isAdmin}
                        onMigrateClick={(vmId) => {
                          const found = vms.find((v) => v.id === vmId);
                          if (found) setMigrateVm(found);
                        }}
                      />
                    ))}
                  </div>
                  <HeatmapPanel hosts={heatmapHosts} />
                </div>
              )}

              {/* BILLING TAB */}
              {tab === "billing" && (
                <BillingPanel
                  bill={bill}
                  tenants={tenants}
                  selectedTenantId={isAdmin ? billTenantId : user.id}
                  isAdmin={isAdmin}
                  onSelectTenant={(id) => {
                    setBillTenantId(id);
                    fetchBill(id);
                  }}
                />
              )}

              {/* AUTOSCALE TAB */}
              {tab === "autoscale" && (
                <AutoScalePanel
                  groups={asgGroups}
                  vms={vms}
                  osImages={config?.osImages || []}
                  onRefresh={fetchAll}
                  onToast={showToast}
                />
              )}

              {/* EVENT LOG TAB */}
              {tab === "events" && (
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-100">
                    <h2 className="text-base font-bold text-slate-900">
                      Audit & Lifecycle Event Log
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Immutable ledger of creations, starts, stops, terminations, migrations, rejections, policy switches, and consolidations.
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="text-left px-5 py-2.5">Timestamp</th>
                          <th className="text-left px-3 py-2.5">Event</th>
                          <th className="text-left px-3 py-2.5">Tenant</th>
                          <th className="text-left px-3 py-2.5">Actor</th>
                          <th className="text-left px-5 py-2.5">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {events.map((ev) => (
                          <tr key={ev.id} className="hover:bg-slate-50/70">
                            <td className="px-5 py-2.5 font-mono text-slate-500 whitespace-nowrap">
                              {formatDateTime(ev.timestamp)}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-md border font-mono ${eventBadgeColor(ev.event_type)}`}
                              >
                                {ev.event_type}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 text-slate-700 whitespace-nowrap">
                              {ev.tenant_name}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-slate-500 whitespace-nowrap">
                              {ev.actor}
                            </td>
                            <td className="px-5 py-2.5 text-slate-700">{ev.details}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* AI ADVISOR TAB */}
              {tab === "ai" && (
                <div className="max-w-3xl space-y-5">
                  <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
                    <div className="flex items-center gap-2.5 mb-3">
                      <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                        <Sparkles className="w-5 h-5" />
                      </div>
                      <div>
                        <h2 className="text-lg font-bold text-slate-900">
                          Plain-English VM Advisor (AI Bonus)
                        </h2>
                        <p className="text-xs text-slate-500">
                          Describe your class or project in English — get an instant recommended VM size & OS image.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2.5 mt-4">
                      <input
                        value={aiQuery}
                        onChange={(e) => setAiQuery(e.target.value)}
                        placeholder='e.g. "a Linux machine for a Python lab of 40 students"'
                        className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      />
                      <button
                        type="button"
                        disabled={aiBusy || !aiQuery.trim()}
                        onClick={() => runAiAdvisor(aiQuery)}
                        className="px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-300 text-white text-sm font-bold flex items-center justify-center gap-2"
                      >
                        {aiBusy ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Sparkles className="w-4 h-4" />
                        )}
                        Recommend
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-2 mt-3">
                      {[
                        "a Linux machine for a Python lab of 40 students",
                        "small Alpine server for Redis cache",
                        "heavy ML training machine with lots of RAM",
                        "database server for 60 concurrent users",
                      ].map((ex) => (
                        <button
                          key={ex}
                          type="button"
                          onClick={() => {
                            setAiQuery(ex);
                            runAiAdvisor(ex);
                          }}
                          className="text-[11px] px-2.5 py-1 rounded-full bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-slate-600 transition"
                        >
                          &ldquo;{ex}&rdquo;
                        </button>
                      ))}
                    </div>

                    {aiResult && (
                      <div className="mt-6 rounded-xl border border-indigo-200 bg-indigo-50/50 p-5 space-y-3">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <div className="font-mono font-bold text-base text-slate-900">
                            {aiResult.name}
                          </div>
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
                            {aiResult.source === "huggingface"
                              ? "Hugging Face Model"
                              : "Smart Sizing Engine"}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                          <div className="bg-white rounded-lg p-2.5 border border-indigo-100">
                            <div className="text-slate-400">vCPU</div>
                            <div className="font-mono font-bold text-base">{aiResult.vcpu}</div>
                          </div>
                          <div className="bg-white rounded-lg p-2.5 border border-indigo-100">
                            <div className="text-slate-400">RAM</div>
                            <div className="font-mono font-bold text-base">{aiResult.ram_gb} GB</div>
                          </div>
                          <div className="bg-white rounded-lg p-2.5 border border-indigo-100">
                            <div className="text-slate-400">OS Image</div>
                            <div className="font-semibold text-slate-800 mt-0.5">{aiResult.os_image_name}</div>
                          </div>
                          <div className="bg-white rounded-lg p-2.5 border border-indigo-100">
                            <div className="text-slate-400">Est. Cost</div>
                            <div className="font-mono font-bold text-base text-emerald-700">
                              ₹{aiResult.estimated_cost_per_hour.toFixed(2)}/hr
                            </div>
                          </div>
                        </div>
                        <p className="text-xs text-slate-700 leading-relaxed">
                          <strong>Why:</strong> {aiResult.reasoning}
                        </p>
                        <button
                          type="button"
                          onClick={() => setLaunchOpen(true)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Open Launch VM Modal
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* API DOCS TAB */}
              {tab === "api" && (
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-4">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      REST API Reference
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Live serverless endpoints deployed alongside this console.
                    </p>
                  </div>
                  <div className="divide-y divide-slate-100 text-xs">
                    {[
                      { method: "GET", path: "/health", desc: "Mandatory evaluator health check returning { roll_no, problem: 1, commit }" },
                      { method: "GET", path: "/api/hosts", desc: "All 4 physical hosts with physical/virtual capacity, live used/free, power state" },
                      { method: "POST", path: "/api/hosts/consolidate", desc: "Admin bonus: bin-packs VMs, powers off empty hosts, reports energy saved" },
                      { method: "GET", path: "/api/hosts/heatmap", desc: "Bonus: time-series CPU & RAM utilisation per host" },
                      { method: "GET", path: "/api/vms", desc: "Lists VMs (tenant-isolated for non-admins)" },
                      { method: "POST", path: "/api/vms", desc: "Creates & places VM using active Best-Fit/First-Fit policy; HTTP 409 with exact reason if full" },
                      { method: "PATCH", path: "/api/vms/{id}", desc: "Lifecycle & migration: action = start | stop | terminate | migrate | set_cpu_load" },
                      { method: "GET", path: "/api/tenants/{id}/bill", desc: "Event-log metered bill (₹3/vCPU-hr + ₹0.50/GB-hr) with tenant isolation" },
                      { method: "GET/PATCH", path: "/api/config", desc: "Reads system parameters; Admin PATCH switches Best-Fit ↔ First-Fit" },
                      { method: "POST", path: "/api/autoscale/evaluate", desc: "Bonus: scales out ASG when avg CPU crosses threshold" },
                      { method: "POST", path: "/api/ai/recommend", desc: "AI bonus: turns plain-English lab description into VM size & OS image" },
                    ].map((ep) => (
                      <div
                        key={ep.path + ep.method}
                        className="py-2.5 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4"
                      >
                        <span className="font-mono font-bold text-[10px] px-2 py-0.5 rounded bg-slate-900 text-white w-20 text-center shrink-0">
                          {ep.method}
                        </span>
                        <code className="font-mono font-semibold text-blue-700 w-56 shrink-0">
                          {ep.path}
                        </code>
                        <span className="text-slate-600">{ep.desc}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Modals */}
      <LaunchVmModal
        open={launchOpen}
        onClose={() => setLaunchOpen(false)}
        osImages={config?.osImages || []}
        tenants={tenants}
        currentUserRole={user.role}
        currentUserId={user.id}
        activePolicy={policy}
        billingRates={{
          vcpu: config?.billingRateVcpuPerHour ?? 3,
          ram: config?.billingRateRamGbPerHour ?? 0.5,
        }}
        onCreated={(msg) => {
          showToast("success", msg);
          fetchAll();
        }}
      />

      <MigrateVmModal
        vm={migrateVm}
        hosts={hosts}
        onClose={() => setMigrateVm(null)}
        onMigrated={(msg) => {
          showToast("success", msg);
          fetchAll();
        }}
      />
    </div>
  );
}
