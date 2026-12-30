import { NextResponse } from "next/server";
import { getSessionFromCookies } from "@/lib/auth";
import { db } from "@/lib/db";
import { handleApiError } from "@/lib/api-error";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const session = await getSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const url = new URL(req.url);
    const limitParam = Number(url.searchParams.get("limit") || "150");
    const limit = Math.min(Math.max(10, limitParam), 500);

    const [events, hosts, tenants] = await Promise.all([
      db.getEvents(limit),
      db.getHosts(),
      db.getTenants(),
    ]);

    const visible =
      session.role === "admin"
        ? events
        : events.filter((e) => e.tenant_id === session.tenantId);

    const hostMap = new Map(hosts.map((h) => [h.id, h.name]));
    const tenantMap = new Map(tenants.map((t) => [t.id, t.name]));

    return NextResponse.json({
      events: visible.map((ev) => ({
        ...ev,
        from_host_name: ev.from_host_id
          ? hostMap.get(ev.from_host_id) ?? ev.from_host_id
          : null,
        to_host_name: ev.to_host_id
          ? hostMap.get(ev.to_host_id) ?? ev.to_host_id
          : null,
        tenant_name: ev.tenant_id
          ? tenantMap.get(ev.tenant_id) ?? ev.tenant_id
          : "Cluster",
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
