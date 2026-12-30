import { NextResponse } from "next/server";
import { z } from "zod";
import { getPublicSystemConfig } from "@/config/system.config";
import { getSessionFromCookies } from "@/lib/auth";
import { db, getStorageMode } from "@/lib/db";
import { handleApiError } from "@/lib/api-error";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const placementPolicy = await db.getPlacementPolicy();
    return NextResponse.json({
      ...getPublicSystemConfig(),
      activePlacementPolicy: placementPolicy,
      storageMode: getStorageMode(),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

const policySchema = z.object({
  placement_policy: z.enum(["Best-Fit", "First-Fit"]),
});

export async function PATCH(req: Request) {
  try {
    const session = await getSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    if (session.role !== "admin") {
      return NextResponse.json(
        { error: "Only administrators can change the placement policy." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const parsed = policySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "placement_policy must be 'Best-Fit' or 'First-Fit'." },
        { status: 400 }
      );
    }

    const prevPolicy = await db.getPlacementPolicy();
    await db.setPlacementPolicy(parsed.data.placement_policy);

    await db.appendEvent({
      event_type: "POLICY_CHANGED",
      vm_id: null,
      vm_name: null,
      tenant_id: null,
      from_host_id: null,
      to_host_id: null,
      vcpu: null,
      ram_gb: null,
      actor: session.email,
      details: `Placement policy switched from ${prevPolicy} to ${parsed.data.placement_policy}`,
    });

    return NextResponse.json({
      placement_policy: parsed.data.placement_policy,
      previous_policy: prevPolicy,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
