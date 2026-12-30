"use client";

import { useState } from "react";
import {
  ReceiptIndianRupee,
  Download,
  Clock,
  Cpu,
  MemoryStick,
  Info,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import type { PublicTenant, TenantBillReport } from "@/types";
import { formatDateTime, formatDuration, formatInr } from "@/lib/format";

export default function BillingPanel({
  bill,
  tenants,
  selectedTenantId,
  isAdmin,
  onSelectTenant,
}: {
  bill: TenantBillReport | null;
  tenants: PublicTenant[];
  selectedTenantId: string;
  isAdmin: boolean;
  onSelectTenant: (id: string) => void;
}) {
  const [expandedVmId, setExpandedVmId] = useState<string | null>(null);

  function exportCsv() {
    if (!bill) return;
    const headers = [
      "VM Name",
      "vCPU",
      "RAM (GB)",
      "Start Time",
      "End Time",
      "Status",
      "Duration (Hours)",
      "CPU Cost (INR)",
      "RAM Cost (INR)",
      "Total Cost (INR)",
    ];
    const rows = bill.periods.map((p) => [
      p.vm_name,
      p.vcpu,
      p.ram_gb,
      p.start_time,
      p.end_time,
      p.is_active ? "Active Running" : "Completed",
      p.duration_hours.toFixed(4),
      p.cpu_cost.toFixed(2),
      p.ram_cost.toFixed(2),
      p.total_cost.toFixed(2),
    ]);
    const csv = [headers, ...rows].map((r) => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nimbuslab-bill-${bill.tenant_name.toLowerCase().replace(/\s+/g, "-")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      {/* Header & tenant selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Metering & Billing</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Simulated INR invoices derived strictly from VM Running periods in the event log
          </p>
        </div>

        <div className="flex items-center gap-2">
          {isAdmin && (
            <select
              value={selectedTenantId}
              onChange={(e) => onSelectTenant(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
            >
              {tenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            disabled={!bill || bill.periods.length === 0}
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-semibold text-slate-700"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Explicit metering rule callout */}
      <div className="rounded-xl border border-blue-200 bg-blue-50/80 px-4 py-3 flex items-start gap-2.5 text-xs text-blue-900">
        <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
        <div>
          <span className="font-bold">Accurate Event-Log Metering:</span> Every charge is
          replayed from <code className="font-mono bg-blue-100 px-1 rounded">VM_STARTED</code> →{" "}
          <code className="font-mono bg-blue-100 px-1 rounded">VM_STOPPED / VM_TERMINATED</code>{" "}
          intervals — <strong>never time since VM creation</strong>. Rates:{" "}
          <strong>₹3.00 / vCPU-hour</strong> and <strong>₹0.50 / GB-hour of RAM</strong>.
        </div>
      </div>

      {!bill ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-400">
          Loading billing report…
        </div>
      ) : (
        <>
          {/* KPI Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Total Amount Due</span>
                <ReceiptIndianRupee className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2 font-mono">
                {formatInr(bill.totals.grand_total)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                {bill.totals.period_count} metered running period(s)
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Total Running Time</span>
                <Clock className="w-4 h-4 text-blue-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2 font-mono">
                {formatDuration(bill.totals.total_hours)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                {bill.totals.total_hours.toFixed(2)} cumulative VM-hrs
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Compute Charge (CPU)</span>
                <Cpu className="w-4 h-4 text-indigo-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2 font-mono">
                {formatInr(bill.totals.cpu_cost)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                {bill.totals.total_vcpu_hours.toFixed(2)} vCPU-hrs × ₹{bill.rates.vcpu_per_hour}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Memory Charge (RAM)</span>
                <MemoryStick className="w-4 h-4 text-violet-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2 font-mono">
                {formatInr(bill.totals.ram_cost)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                {bill.totals.total_ram_gb_hours.toFixed(2)} GB-hrs × ₹{bill.rates.ram_gb_per_hour}
              </div>
            </div>
          </div>

          {/* Per-VM Breakdown */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Itemized Bill — {bill.tenant_name}
              </h3>
              <span className="text-[11px] text-slate-400">
                Click any VM row to inspect exact start → stop intervals
              </span>
            </div>

            {bill.vms.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-400">
                No VMs found for this tenant yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="text-left px-5 py-2.5">VM Name</th>
                      <th className="text-left px-3 py-2.5">Status</th>
                      <th className="text-right px-3 py-2.5">Size</th>
                      <th className="text-right px-3 py-2.5">Periods</th>
                      <th className="text-right px-3 py-2.5">Running Time</th>
                      <th className="text-right px-3 py-2.5">CPU Cost</th>
                      <th className="text-right px-3 py-2.5">RAM Cost</th>
                      <th className="text-right px-5 py-2.5">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bill.vms.map((vm) => {
                      const isExpanded = expandedVmId === vm.vm_id;
                      return (
                        <>
                          <tr
                            key={vm.vm_id}
                            onClick={() =>
                              setExpandedVmId(isExpanded ? null : vm.vm_id)
                            }
                            className="hover:bg-slate-50 cursor-pointer"
                          >
                            <td className="px-5 py-3 font-mono font-semibold text-slate-900 flex items-center gap-1.5">
                              {isExpanded ? (
                                <ChevronDown className="w-4 h-4 text-slate-400" />
                              ) : (
                                <ChevronRight className="w-4 h-4 text-slate-400" />
                              )}
                              {vm.vm_name}
                            </td>
                            <td className="px-3 py-3">
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                  vm.status === "Running"
                                    ? "bg-emerald-50 text-emerald-700"
                                    : vm.status === "Stopped"
                                      ? "bg-amber-50 text-amber-700"
                                      : "bg-slate-100 text-slate-600"
                                }`}
                              >
                                {vm.status}
                              </span>
                            </td>
                            <td className="px-3 py-3 text-right font-mono text-xs text-slate-600">
                              {vm.vcpu} vCPU · {vm.ram_gb} GB
                            </td>
                            <td className="px-3 py-3 text-right font-mono text-xs text-slate-600">
                              {vm.period_count}
                            </td>
                            <td className="px-3 py-3 text-right font-mono text-xs text-slate-700">
                              {formatDuration(vm.total_hours)}
                            </td>
                            <td className="px-3 py-3 text-right font-mono text-xs text-slate-700">
                              {formatInr(vm.cpu_cost)}
                            </td>
                            <td className="px-3 py-3 text-right font-mono text-xs text-slate-700">
                              {formatInr(vm.ram_cost)}
                            </td>
                            <td className="px-5 py-3 text-right font-mono font-bold text-slate-900">
                              {formatInr(vm.total_cost)}
                            </td>
                          </tr>
                          {isExpanded && (
                            <tr key={`${vm.vm_id}-periods`} className="bg-slate-50/70">
                              <td colSpan={8} className="px-8 py-3">
                                <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-2">
                                  Running Periods from Event Log
                                </div>
                                {vm.periods.length === 0 ? (
                                  <div className="text-xs text-slate-400 italic">
                                    No recorded Running intervals.
                                  </div>
                                ) : (
                                  <div className="space-y-1.5">
                                    {vm.periods.map((p, idx) => (
                                      <div
                                        key={idx}
                                        className="flex flex-wrap items-center justify-between gap-2 text-xs bg-white border border-slate-200 rounded-lg px-3 py-2"
                                      >
                                        <div className="font-mono text-slate-700">
                                          {formatDateTime(p.start_time)} →{" "}
                                          {p.is_active ? (
                                            <span className="text-emerald-600 font-semibold">
                                              Now (Active)
                                            </span>
                                          ) : (
                                            formatDateTime(p.end_time)
                                          )}
                                        </div>
                                        <div className="flex items-center gap-4 font-mono">
                                          <span className="text-slate-500">
                                            {formatDuration(p.duration_hours)}
                                          </span>
                                          <span className="text-slate-600">
                                            CPU {formatInr(p.cpu_cost)} + RAM{" "}
                                            {formatInr(p.ram_cost)}
                                          </span>
                                          <span className="font-bold text-slate-900">
                                            {formatInr(p.total_cost)}
                                          </span>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </td>
                            </tr>
                          )}
                        </>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
