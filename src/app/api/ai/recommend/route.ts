import { NextResponse } from "next/server";
import { z } from "zod";
import { recommendVmFromPrompt } from "@/lib/ai-advisor";
import { handleApiError } from "@/lib/api-error";

const promptSchema = z.object({
  prompt: z.string().trim().min(3, "Please describe what you need the VM for.").max(500),
});

/**
 * POST /api/ai/recommend (Optional AI Bonus)
 * Converts a plain-English request into a concrete VM size & OS image.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = promptSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Please enter a short description." },
        { status: 400 }
      );
    }

    const recommendation = await recommendVmFromPrompt(parsed.data.prompt);
    return NextResponse.json(recommendation);
  } catch (err) {
    return handleApiError(err);
  }
}
