"use client";

import { useState } from "react";
import {
  X,
  Plus,
  Sparkles,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Disc,
} from "lucide-react";
import type { OsImageSpec, PlacementPolicy } from "@/config/system.config";
import type { PublicTenant } from "@/types";

export default function LaunchVmModal({
  open,
  onClose,
  osImages,
  tenants,
  currentUserRole,
  currentUserId,
  activePolicy,
  billingRates,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  osImages: OsImageSpec[];
  tenants: PublicTenant[];
  currentUserRole: "admin" | "tenant";
  currentUserId: string;
  activePolicy: PlacementPolicy;
  billingRates: { vcpu: number; ram: number };
  onCreated: (message: string) => void;
}) {
  const [name, setName] = useState("");
  const [tenantId, setTenantId] = useState(
    currentUserRole === "admin"
      ? tenants.find((t) => t.role === "tenant")?.id || currentUserId
      : currentUserId
  );
  const [vcpu, setVcpu] = useState(2);
  const [ramGb, setRamGb] = useState(4);
  const [osImage, setOsImage] = useState(osImages[0]?.id || "ubuntu-24.04");
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const estHourlyCost = vcpu * billingRates.vcpu + ramGb * billingRates.ram;

  async function askAi() {
    if (!aiPrompt.trim()) return;
    setAiLoading(true);
    setAiNote(null);
    setError(null);
    try {
      const res = await fetch("/api/ai/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: aiPrompt }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "AI advisor failed.");
        return;
      }
      setName(data.name);
      setVcpu(data.vcpu);
      setRamGb(data.ram_gb);
      setOsImage(data.os_image);
      setAiNote(
        `${data.workload_type} (${data.source === "huggingface" ? "Hugging Face AI" : "Smart Sizing Engine"}): ${data.reasoning}`
      );
    } catch {
      setError("Could not reach AI advisor.");
    } finally {
      setAiLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/vms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          tenant_id: currentUserRole === "admin" ? tenantId : currentUserId,
          vcpu,
          ram_gb: ramGb,
          os_image: osImage,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        // Show exact placement rejection reason!
        setError(data.error || "VM placement failed.");
        return;
      }
      setName("");
      setAiPrompt("");
      setAiNote(null);
      const wokeNote = data.woke_host ? " (auto-woke powered-off host)" : "";
      onCreated(
        `Launched "${data.vm.name}" on ${data.placed_on_host} via ${data.policy_used}${wokeNote}.`
      );
      onClose();
    } catch {
      setError("Network error while creating VM.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 sticky top-0 bg-white z-10">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Launch Virtual Machine</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Scheduler policy:{" "}
              <span className="font-semibold text-blue-700">{activePolicy}</span> ·
              Auto-places on best eligible physical host
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* AI Plain-English Helper */}
          <div className="rounded-xl bg-gradient-to-r from-indigo-50 to-blue-50 border border-indigo-200/80 p-4">
            <div className="flex items-center gap-2 text-xs font-bold text-indigo-800 mb-2">
              <Sparkles className="w-4 h-4 text-indigo-600" />
              <span>AI VM Sizer (Optional Bonus)</span>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder='Try: "a Linux machine for a Python lab of 40 students"'
                className="flex-1 rounded-lg border border-indigo-200 bg-white px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              <button
                type="button"
                onClick={askAi}
                disabled={aiLoading || !aiPrompt.trim()}
                className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-300 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0"
              >
                {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                Suggest
              </button>
            </div>
            {aiNote && (
              <div className="mt-2.5 flex items-start gap-2 text-xs text-indigo-900 bg-white/80 rounded-lg p-2.5 border border-indigo-100">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{aiNote}</span>
              </div>
            )}
          </div>

          {error && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800 flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-xs uppercase tracking-wide text-rose-700">
                  Placement Rejected
                </div>
                <div className="mt-0.5 font-medium">{error}</div>
              </div>
            </div>
          )}

          {/* Basic info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                VM Name
              </label>
              <input
                required
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. web-server-01"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            {currentUserRole === "admin" ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Assign Tenant
                </label>
                <select
                  value={tenantId}
                  onChange={(e) => setTenantId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                >
                  {tenants.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.department})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tenant Account
                </label>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
                  {tenants.find((t) => t.id === currentUserId)?.name || "Your Tenant"}
                </div>
              </div>
            )}
          </div>

          {/* Compute sliders */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 p-3.5 bg-slate-50/70">
              <div className="flex justify-between items-center mb-2">
                <label className="text-xs font-semibold text-slate-700">vCPU Cores</label>
                <input
                  type="number"
                  min={1}
                  max={24}
                  value={vcpu}
                  onChange={(e) => setVcpu(Math.max(1, Math.min(24, Number(e.target.value) || 1)))}
                  className="w-16 text-right font-mono font-bold text-sm rounded border border-slate-300 bg-white px-2 py-0.5"
                />
              </div>
              <input
                type="range"
                min={1}
                max={24}
                value={vcpu}
                onChange={(e) => setVcpu(Number(e.target.value))}
                className="w-full accent-blue-600"
              />
              <div className="flex justify-between text-[10px] text-slate-400 mt-1">
                <span>1 vCPU</span>
                <span>Host max: 24 vCPU</span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 p-3.5 bg-slate-50/70">
              <div className="flex justify-between items-center mb-2">
                <label className="text-xs font-semibold text-slate-700">RAM (GB)</label>
                <input
                  type="number"
                  min={1}
                  max={32}
                  value={ramGb}
                  onChange={(e) => setRamGb(Math.max(1, Math.min(32, Number(e.target.value) || 1)))}
                  className="w-16 text-right font-mono font-bold text-sm rounded border border-slate-300 bg-white px-2 py-0.5"
                />
              </div>
              <input
                type="range"
                min={1}
                max={32}
                value={ramGb}
                onChange={(e) => setRamGb(Number(e.target.value))}
                className="w-full accent-indigo-600"
              />
              <div className="flex justify-between text-[10px] text-slate-400 mt-1">
                <span>1 GB</span>
                <span>Host max: 32 GB (no overcommit)</span>
              </div>
            </div>
          </div>

          {/* OS Image Catalogue */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              OS Image Catalogue ({osImages.length} images)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {osImages.map((img) => {
                const selected = osImage === img.id;
                return (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => setOsImage(img.id)}
                    className={`p-3 rounded-xl border text-left transition ${
                      selected
                        ? "border-blue-600 bg-blue-50 ring-2 ring-blue-500/20"
                        : "border-slate-200 hover:border-slate-300 bg-white"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <Disc className={`w-3.5 h-3.5 ${selected ? "text-blue-600" : "text-slate-400"}`} />
                        {img.name}
                      </span>
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                        {img.tag}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">
                      {img.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Footer with cost preview */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-slate-200">
            <div className="text-xs text-slate-600">
              Estimated metered rate while Running:{" "}
              <span className="font-mono font-bold text-slate-900 text-sm">
                ₹{estHourlyCost.toFixed(2)}/hr
              </span>
              <div className="text-[11px] text-slate-400">
                ₹{(vcpu * billingRates.vcpu).toFixed(2)} CPU + ₹
                {(ramGb * billingRates.ram).toFixed(2)} RAM · ₹0 while Stopped
              </div>
            </div>
            <div className="flex items-center gap-2 justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !name.trim()}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white text-sm font-semibold flex items-center gap-1.5 shadow-sm"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                Deploy VM
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
