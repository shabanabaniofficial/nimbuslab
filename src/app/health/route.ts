import { NextResponse } from "next/server";
import { getCommitSha, getRollNo, SYSTEM_CONFIG } from "@/config/system.config";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Mandatory Hackathon Health Endpoint: GET /health
 * Returns exact JSON required for automated evaluation:
 * { "roll_no": "...", "problem": 1, "commit": "..." }
 */
export async function GET() {
  const health = await db.checkHealth();
  return NextResponse.json(
    {
      roll_no: getRollNo(),
      problem: SYSTEM_CONFIG.PROBLEM_NUMBER,
      commit: getCommitSha(),
      status: health.ok ? "ok" : "degraded",
      storage: health.mode,
    },
    { status: 200 }
  );
}
