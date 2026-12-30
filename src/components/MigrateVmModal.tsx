"use client";

import { useState } from "react";
import { X, ArrowLeftRight, Server, Loader2, AlertTriangle } from "lucide-react";
import type { HostWithStats, VmView } from "@/types";

export default function MigrateVmModal({
  vm,
  hosts,
  onClose,
  onMigrated,
}: {
  vm: VmView | null;
  hosts: HostWithStats[];
  onClose: () => void;
  onMigrated: (message: string) => void;
}) {
  const [targetHostId, setTargetHostId] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!vm) return null;

  const eligibleHosts = hosts.filter((h) => h.id !== vm.host_id);

  async function handleMigrate() {
    if (!targetHostId || !vm) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/vms/${vm.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "migrate", target_host_id: targetHostId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Migration failed.");
        return;
      }
      setTargetHostId("");
      onMigrated(data.message);
      onClose();
    } catch {
      setError("Network error during live migration.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center">
              <ArrowLeftRight className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Live VM Migration</h2>
              <p className="text-xs text-slate-500">
                Move <span className="font-mono font-semibold text-slate-800">{vm.name}</span>{" "}
                ({vm.vcpu} vCPU, {vm.ram_gb} GB RAM) from{" "}
                <span className="font-mono">{vm.host_name}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
              Select Destination Host
            </div>
            {eligibleHosts.map((h) => {
              const fits = h.vcpu_free >= vm.vcpu && h.ram_free_gb >= vm.ram_gb;
              const selected = targetHostId === h.id;
              return (
                <button
                  key={h.id}
                  type="button"
                  disabled={!fits}
                  onClick={() => setTargetHostId(h.id)}
                  className={`w-full p-3.5 rounded-xl border text-left transition flex items-center justify-between ${
                    !fits
                      ? "bg-slate-50 border-slate-200 opacity-60 cursor-not-allowed"
                      : selected
                        ? "border-blue-600 bg-blue-50 ring-2 ring-blue-500/20"
                        : "border-slate-200 hover:border-blue-300 bg-white"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <Server className={`w-4 h-4 ${fits ? "text-blue-600" : "text-slate-400"}`} />
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-sm text-slate-900">
                          {h.name}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                          {h.power_state === "on" ? "ON" : "POWERED OFF (will wake)"}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 font-mono mt-0.5">
                        Free: {h.vcpu_free}/{h.vcpu_capacity} vCPU · {h.ram_free_gb}/{h.ram_gb} GB RAM
                      </div>
                    </div>
                  </div>
                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                      fits
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-rose-50 text-rose-700"
                    }`}
                  >
                    {fits ? "Fits" : "Insufficient"}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!targetHostId || loading}
              onClick={handleMigrate}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white text-sm font-semibold flex items-center gap-1.5"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ArrowLeftRight className="w-4 h-4" />
              )}
              Migrate Live
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
