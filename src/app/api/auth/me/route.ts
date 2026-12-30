import { NextResponse } from "next/server";
import { getSessionFromCookies } from "@/lib/auth";
import { db } from "@/lib/db";
import { handleApiError } from "@/lib/api-error";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await getSessionFromCookies();
    if (!session) {
      return NextResponse.json({ user: null }, { status: 200 });
    }
    const tenant = await db.getTenantById(session.tenantId);
    if (!tenant) {
      return NextResponse.json({ user: null }, { status: 200 });
    }
    return NextResponse.json({
      user: {
        id: tenant.id,
        name: tenant.name,
        email: tenant.email,
        role: tenant.role,
        department: tenant.department,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
