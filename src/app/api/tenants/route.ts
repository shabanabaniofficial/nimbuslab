import { NextResponse } from "next/server";
import { getSessionFromCookies } from "@/lib/auth";
import { db } from "@/lib/db";
import { handleApiError } from "@/lib/api-error";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await getSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const tenants = await db.getTenants();
    const visible =
      session.role === "admin"
        ? tenants
        : tenants.filter((t) => t.id === session.tenantId);

    return NextResponse.json({
      tenants: visible.map(({ password_hash: _pw, ...pub }) => pub),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
