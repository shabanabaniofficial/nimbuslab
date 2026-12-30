"use client";

import { useState } from "react";
import { Activity } from "lucide-react";

interface HeatmapHost {
  host_id: string;
  host_name: string;
  zone: string;
  power_state: "on" | "powered_off";
  points: Array<{
    id: string;
    cpu_pct: number;
    ram_pct: number;
    vcpu_used: number;
    vcpu_capacity: number;
    ram_used_gb: number;
    ram_capacity_gb: number;
    recorded_at: string;
  }>;
}

function getHeatColor(pct: number): string {
  if (pct <= 0) return "bg-slate-100 text-slate-400 border-slate-200";
  if (pct < 20) return "bg-sky-100 text-sky-800 border-sky-200";
  if (pct < 40) return "bg-blue-200 text-blue-900 border-blue-300";
  if (pct < 60) return "bg-indigo-400 text-white border-indigo-500";
  if (pct < 80) return "bg-amber-400 text-amber-950 border-amber-500";
  return "bg-rose-500 text-white border-rose-600";
}

function formatShortTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export default function HeatmapPanel({ hosts }: { hosts: HeatmapHost[] }) {
  const [metric, setMetric] = useState<"cpu" | "ram">("cpu");

  const maxPoints = Math.max(0, ...hosts.map((h) => h.points.length));
  const referencePoints =
    hosts.find((h) => h.points.length === maxPoints)?.points ?? [];

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center">
            <Activity className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Host Utilisation Heatmap Over Time
            </h3>
            <p className="text-xs text-slate-500">
              Snapshots captured from cloud DB on every VM lifecycle event
            </p>
          </div>
        </div>

        <div className="inline-flex bg-slate-100 p-1 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setMetric("cpu")}
            className={`px-3 py-1 text-xs font-semibold rounded-md transition ${
              metric === "cpu"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            vCPU %
          </button>
          <button
            type="button"
            onClick={() => setMetric("ram")}
            className={`px-3 py-1 text-xs font-semibold rounded-md transition ${
              metric === "ram"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            RAM %
          </button>
        </div>
      </div>

      {hosts.length === 0 || maxPoints === 0 ? (
        <div className="text-sm text-slate-400 text-center py-8">
          No utilization snapshots recorded yet.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-1.5 min-w-[640px]">
            <thead>
              <tr>
                <th className="text-left text-[11px] font-semibold text-slate-500 pb-1 w-28">
                  Host
                </th>
                {referencePoints.map((pt, i) => (
                  <th
                    key={i}
                    className="text-center text-[10px] font-mono text-slate-400 pb-1 font-medium"
                  >
                    {formatShortTime(pt.recorded_at)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {hosts.map((host) => (
                <tr key={host.host_id}>
                  <td className="pr-2">
                    <div className="font-mono font-bold text-xs text-slate-800">
                      {host.host_name}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {host.power_state === "on" ? host.zone : "Powered Off"}
                    </div>
                  </td>
                  {referencePoints.map((_, idx) => {
                    const pt = host.points[idx];
                    if (!pt) {
                      return (
                        <td key={idx}>
                          <div className="h-9 rounded-md bg-slate-50 border border-dashed border-slate-200" />
                        </td>
                      );
                    }
                    const value = metric === "cpu" ? pt.cpu_pct : pt.ram_pct;
                    const tooltip =
                      metric === "cpu"
                        ? `${host.host_name} @ ${formatShortTime(pt.recorded_at)}: ${pt.vcpu_used}/${pt.vcpu_capacity} vCPU (${pt.cpu_pct}%)`
                        : `${host.host_name} @ ${formatShortTime(pt.recorded_at)}: ${pt.ram_used_gb}/${pt.ram_capacity_gb} GB RAM (${pt.ram_pct}%)`;
                    return (
                      <td key={idx}>
                        <div
                          title={tooltip}
                          className={`h-9 rounded-md border flex items-center justify-center text-[11px] font-mono font-bold transition hover:scale-105 cursor-default ${getHeatColor(value)}`}
                        >
                          {Math.round(value)}%
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Legend */}
      <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <span>Showing last {maxPoints} recorded intervals</span>
        <div className="flex items-center gap-1.5">
          <span>0%</span>
          <span className="w-4 h-3 rounded bg-slate-100 border border-slate-200" />
          <span className="w-4 h-3 rounded bg-sky-100 border border-sky-200" />
          <span className="w-4 h-3 rounded bg-blue-200 border border-blue-300" />
          <span className="w-4 h-3 rounded bg-indigo-400 border border-indigo-500" />
          <span className="w-4 h-3 rounded bg-amber-400 border border-amber-500" />
          <span className="w-4 h-3 rounded bg-rose-500 border border-rose-600" />
          <span>100%</span>
        </div>
      </div>
    </div>
  );
}
