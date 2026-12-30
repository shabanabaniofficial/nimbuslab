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
      name: SYSTEM_CONFIG.STUDENT_NAME,
      class: SYSTEM_CONFIG.CLASS_SECTION,
      branch: SYSTEM_CONFIG.BRANCH,
      course: SYSTEM_CONFIG.COURSE_DEGREE,
      college: SYSTEM_CONFIG.INSTITUTION,
      status: health.ok ? "ok" : "degraded",
      storage: health.mode,
    },
    { status: 200 }
  );
}
