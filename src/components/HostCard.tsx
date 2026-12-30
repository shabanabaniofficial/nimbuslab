"use client";

import { Server, Power, Cpu, MemoryStick } from "lucide-react";
import type { HostWithStats } from "@/types";

export default function HostCard({
  host,
  isAdmin,
  onMigrateClick,
}: {
  host: HostWithStats;
  isAdmin: boolean;
  onMigrateClick?: (vmId: string) => void;
}) {
  const isOn = host.power_state === "on";
  const cpuBarColor =
    host.cpu_utilization_pct >= 85
      ? "bg-rose-500"
      : host.cpu_utilization_pct >= 60
        ? "bg-amber-500"
        : "bg-blue-600";
  const ramBarColor =
    host.ram_utilization_pct >= 85
      ? "bg-rose-500"
      : host.ram_utilization_pct >= 60
        ? "bg-amber-500"
        : "bg-indigo-600";

  return (
    <div
      className={`rounded-xl border transition shadow-sm ${
        isOn
          ? "bg-white border-slate-200 hover:border-blue-300"
          : "bg-slate-100/80 border-slate-300 border-dashed opacity-85"
      }`}
    >
      {/* Header */}
      <div className="flex items-start justify-between p-4 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2.5">
          <div
            className={`w-9 h-9 rounded-lg flex items-center justify-center ${
              isOn ? "bg-blue-50 text-blue-700" : "bg-slate-200 text-slate-500"
            }`}
          >
            <Server className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-slate-900 font-mono text-sm">
                {host.name}
              </h3>
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                {host.zone}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Physical: {host.physical_cores} cores · {host.ram_gb} GB RAM
            </p>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-full uppercase tracking-wide ${
            isOn
              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
              : "bg-slate-200 text-slate-600 border border-slate-300"
          }`}
        >
          <Power className="w-3 h-3" />
          {isOn ? "ON" : "POWERED OFF"}
        </span>
      </div>

      {/* Resource bars */}
      <div className="p-4 space-y-3">
        <div>
          <div className="flex items-center justify-between text-xs mb-1">
            <span className="font-semibold text-slate-700 flex items-center gap-1">
              <Cpu className="w-3.5 h-3.5 text-blue-600" />
              vCPU (1.5× overcommit)
            </span>
            <span className="font-mono text-slate-800 font-semibold">
              {host.vcpu_used} / {host.vcpu_capacity}
              <span className="text-slate-400 font-normal ml-1">
                ({host.vcpu_free} free)
              </span>
            </span>
          </div>
          <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${cpuBarColor}`}
              style={{ width: `${Math.min(100, host.cpu_utilization_pct)}%` }}
            />
          </div>
          <div className="flex justify-between text-[10px] text-slate-400 mt-0.5">
            <span>{host.cpu_utilization_pct}% allocated</span>
            <span>Virtual capacity: {host.vcpu_capacity} vCPU</span>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between text-xs mb-1">
            <span className="font-semibold text-slate-700 flex items-center gap-1">
              <MemoryStick className="w-3.5 h-3.5 text-indigo-600" />
              RAM (no overcommit)
            </span>
            <span className="font-mono text-slate-800 font-semibold">
              {host.ram_used_gb} / {host.ram_gb} GB
              <span className="text-slate-400 font-normal ml-1">
                ({host.ram_free_gb} GB free)
              </span>
            </span>
          </div>
          <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${ramBarColor}`}
              style={{ width: `${Math.min(100, host.ram_utilization_pct)}%` }}
            />
          </div>
          <div className="flex justify-between text-[10px] text-slate-400 mt-0.5">
            <span>{host.ram_utilization_pct}% allocated</span>
            <span>Strict physical limit: {host.ram_gb} GB</span>
          </div>
        </div>

        {/* Hosted VMs */}
        <div className="pt-2 border-t border-slate-100">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 mb-2">
            <span>
              Hosted VMs ({host.running_vm_count} running · {host.stopped_vm_count} stopped)
            </span>
            {!isAdmin && host.vms.length === 0 && (
              <span className="text-slate-400 font-normal">None of yours here</span>
            )}
          </div>
          {host.vms.length === 0 ? (
            <div className="text-[11px] text-slate-400 italic py-1.5 text-center bg-slate-50 rounded-lg border border-dashed border-slate-200">
              {isOn ? "Idle host — candidate for consolidation" : "Powered off — saving 150 W"}
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {host.vms.map((vm) => (
                <button
                  key={vm.id}
                  type="button"
                  title={
                    isAdmin && vm.status === "Running"
                      ? `Click to live-migrate ${vm.name}`
                      : vm.status === "Stopped"
                        ? "Stopped VM: frees CPU & RAM while pinned to this host"
                        : vm.name
                  }
                  onClick={() => {
                    if (isAdmin && vm.status === "Running" && onMigrateClick) {
                      onMigrateClick(vm.id);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-mono border transition ${
                    vm.status === "Running"
                      ? "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                      : "bg-amber-50/70 text-amber-800 border-amber-300 border-dashed"
                  } ${isAdmin && vm.status === "Running" ? "cursor-pointer" : "cursor-default"}`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      vm.status === "Running" ? "bg-emerald-500" : "bg-amber-500"
                    }`}
                  />
                  <span className="font-semibold">{vm.name}</span>
                  <span className="opacity-70">
                    {vm.vcpu}c/{vm.ram_gb}G
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
