import { NextResponse } from "next/server";
import { z } from "zod";
import { db, newId } from "@/lib/db";
import { createSessionToken, hashPassword, setSessionCookie } from "@/lib/auth";
import { handleApiError } from "@/lib/api-error";

const registerSchema = z.object({
  name: z.string().min(2).max(60),
  email: z.string().email(),
  password: z.string().min(6).max(100),
  department: z.string().min(2).max(60).optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Name (2+ chars), valid email, and password (6+ chars) are required." },
        { status: 400 }
      );
    }

    const existing = await db.getTenantByEmail(parsed.data.email);
    if (existing) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }

    const tenant = await db.createTenant({
      id: newId("tenant"),
      name: parsed.data.name.trim(),
      email: parsed.data.email.trim().toLowerCase(),
      password_hash: hashPassword(parsed.data.password),
      role: "tenant",
      department: parsed.data.department?.trim() || "Student Group",
      created_at: new Date().toISOString(),
    });

    const token = createSessionToken(tenant);
    const res = NextResponse.json(
      {
        user: {
          id: tenant.id,
          name: tenant.name,
          email: tenant.email,
          role: tenant.role,
          department: tenant.department,
        },
      },
      { status: 201 }
    );
    setSessionCookie(res, token);
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
