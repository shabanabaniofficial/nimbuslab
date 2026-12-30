"use client";

import { useState } from "react";
import { Zap, Plus, Flame, Loader2, CheckCircle2, AlertTriangle } from "lucide-react";
import type { AutoScaleGroupView, VmView } from "@/types";
import type { OsImageSpec } from "@/config/system.config";

export default function AutoScalePanel({
  groups,
  vms,
  osImages,
  onRefresh,
  onToast,
}: {
  groups: AutoScaleGroupView[];
  vms: VmView[];
  osImages: OsImageSpec[];
  onRefresh: () => Promise<void>;
  onToast: (type: "success" | "error" | "info", msg: string) => void;
}) {
  const [evaluating, setEvaluating] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [prefix, setPrefix] = useState("worker-node");
  const [vcpu, setVcpu] = useState(2);
  const [ramGb, setRamGb] = useState(4);
  const [osImage, setOsImage] = useState(osImages[0]?.id || "ubuntu-24.04");
  const [threshold, setThreshold] = useState(75);
  const [maxInstances, setMaxInstances] = useState(4);
  const [creating, setCreating] = useState(false);

  async function setCpuLoad(vmId: string, pct: number) {
    const res = await fetch(`/api/vms/${vmId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "set_cpu_load", cpu_load_pct: pct }),
    });
    if (res.ok) {
      await onRefresh();
    }
  }

  async function evaluateGroup(groupId: string) {
    setEvaluating(groupId);
    try {
      const res = await fetch("/api/autoscale/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ group_id: groupId }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast("error", data.error || "Evaluation failed.");
        return;
      }
      const action = data.actions?.[0];
      if (action) {
        onToast(
          action.result === "scaled_out"
            ? "success"
            : action.result === "rejected"
              ? "error"
              : "info",
          action.message
        );
      }
      await onRefresh();
    } finally {
      setEvaluating(null);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await fetch("/api/autoscale", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          template_prefix: prefix,
          vcpu,
          ram_gb: ramGb,
          os_image: osImage,
          cpu_threshold: threshold,
          min_instances: 1,
          max_instances: maxInstances,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast("error", data.error || "Could not create ASG.");
        return;
      }
      setShowCreate(false);
      setName("");
      onToast("success", `Created Auto-Scaling Group "${data.group.name}".`);
      await onRefresh();
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            Auto-Scaling Groups (Elasticity Bonus)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            When a group&apos;s average CPU crosses its threshold, a new VM is launched automatically from its template
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate(!showCreate)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold self-start"
        >
          <Plus className="w-4 h-4" />
          New Scaling Group
        </button>
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="bg-white rounded-xl border border-blue-200 p-5 shadow-sm grid grid-cols-1 sm:grid-cols-3 gap-4"
        >
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Group Name
            </label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Web-API-ASG"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              VM Name Prefix
            </label>
            <input
              required
              value={prefix}
              onChange={(e) => setPrefix(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              OS Image
            </label>
            <select
              value={osImage}
              onChange={(e) => setOsImage(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
            >
              {osImages.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Template vCPU / RAM (GB)
            </label>
            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                max={16}
                value={vcpu}
                onChange={(e) => setVcpu(Number(e.target.value))}
                className="w-1/2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
              />
              <input
                type="number"
                min={1}
                max={32}
                value={ramGb}
                onChange={(e) => setRamGb(Number(e.target.value))}
                className="w-1/2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              CPU Threshold (%)
            </label>
            <input
              type="number"
              min={20}
              max={95}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Max Instances
            </label>
            <input
              type="number"
              min={1}
              max={10}
              value={maxInstances}
              onChange={(e) => setMaxInstances(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
            />
          </div>
          <div className="sm:col-span-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="px-4 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold"
            >
              {creating ? "Creating…" : "Create Group"}
            </button>
          </div>
        </form>
      )}

      {groups.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-400">
          No auto-scaling groups configured for your tenant.
        </div>
      ) : (
        <div className="space-y-4">
          {groups.map((g) => {
            const members = vms.filter((v) => g.vm_ids.includes(v.id));
            const hot = g.avg_cpu_pct >= g.cpu_threshold;
            return (
              <div
                key={g.id}
                className="bg-white rounded-xl border border-slate-200 shadow-sm p-5"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <Zap className="w-4 h-4 text-amber-500" />
                      <h3 className="text-base font-bold text-slate-900">{g.name}</h3>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                        {g.tenant_name}
                      </span>
                      {hot ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                          <AlertTriangle className="w-3 h-3" />
                          THRESHOLD EXCEEDED
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" />
                          HEALTHY
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-1 font-mono">
                      Template: {g.template_prefix}-* ({g.vcpu} vCPU, {g.ram_gb} GB RAM) ·
                      Scale when avg CPU ≥ {g.cpu_threshold}% · Instances:{" "}
                      {g.current_instances} / {g.max_instances}
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <div className="text-[10px] uppercase font-semibold text-slate-400">
                        Avg Group CPU
                      </div>
                      <div
                        className={`text-xl font-mono font-bold ${
                          hot ? "text-rose-600" : "text-slate-900"
                        }`}
                      >
                        {g.avg_cpu_pct}%
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={evaluating === g.id}
                      onClick={() => evaluateGroup(g.id)}
                      className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 disabled:bg-amber-300 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
                    >
                      {evaluating === g.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Zap className="w-3.5 h-3.5" />
                      )}
                      Evaluate & Scale
                    </button>
                  </div>
                </div>

                {/* Member VM simulated CPU load sliders */}
                <div className="mt-4 space-y-2.5">
                  <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    Member VMs (drag slider or spike CPU to simulate traffic)
                  </div>
                  {members.length === 0 ? (
                    <div className="text-xs text-slate-400 italic">
                      No running instances in this group yet.
                    </div>
                  ) : (
                    members.map((vm) => (
                      <div
                        key={vm.id}
                        className="flex flex-col sm:flex-row sm:items-center gap-3 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5"
                      >
                        <div className="min-w-[160px]">
                          <div className="font-mono font-bold text-xs text-slate-900">
                            {vm.name}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            on {vm.host_name} · {vm.vcpu} vCPU / {vm.ram_gb} GB
                          </div>
                        </div>
                        <div className="flex-1 flex items-center gap-3">
                          <input
                            type="range"
                            min={5}
                            max={100}
                            value={vm.cpu_load_pct}
                            onChange={(e) => setCpuLoad(vm.id, Number(e.target.value))}
                            className="flex-1 accent-blue-600"
                          />
                          <span className="font-mono font-bold text-xs w-10 text-right">
                            {Math.round(vm.cpu_load_pct)}%
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setCpuLoad(vm.id, 92)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-semibold self-start sm:self-center"
                        >
                          <Flame className="w-3 h-3" />
                          Spike 92%
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
