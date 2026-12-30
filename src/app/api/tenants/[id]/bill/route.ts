import { NextResponse } from "next/server";
import { getSessionFromCookies } from "@/lib/auth";
import { db } from "@/lib/db";
import { computeTenantBillFromEventLog } from "@/lib/scheduler";
import { handleApiError } from "@/lib/api-error";

export const dynamic = "force-dynamic";

/**
 * GET /api/tenants/{id}/bill
 * Mandatory REST API endpoint with strict tenant isolation.
 * Computes the tenant's bill strictly from Running periods in `event_log`.
 */
export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const { id } = await context.params;
    if (session.role !== "admin" && session.tenantId !== id) {
      return NextResponse.json(
        { error: "Forbidden: tenants can only view their own bill." },
        { status: 403 }
      );
    }

    const tenant = await db.getTenantById(id);
    if (!tenant) {
      return NextResponse.json({ error: "Tenant not found." }, { status: 404 });
    }

    const [vms, events] = await Promise.all([db.getVms(), db.getEvents(1000)]);
    const report = computeTenantBillFromEventLog(tenant, vms, events);
    return NextResponse.json(report);
  } catch (err) {
    return handleApiError(err);
  }
}
