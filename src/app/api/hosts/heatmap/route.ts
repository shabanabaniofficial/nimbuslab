import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleApiError } from "@/lib/api-error";

export const dynamic = "force-dynamic";

/**
 * GET /api/hosts/heatmap (Bonus Feature)
 * Returns host utilization history across time buckets for the visual heatmap.
 */
export async function GET() {
  try {
    const [hosts, snapshots] = await Promise.all([
      db.getHosts(),
      db.getSnapshots(12),
    ]);

    const byHost = hosts.map((host) => ({
      host_id: host.id,
      host_name: host.name,
      zone: host.zone,
      power_state: host.power_state,
      points: snapshots
        .filter((s) => s.host_id === host.id)
        .sort(
          (a, b) =>
            new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime()
        ),
    }));

    return NextResponse.json({ hosts: byHost });
  } catch (err) {
    return handleApiError(err);
  }
}
