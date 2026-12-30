import { NextResponse } from "next/server";
import { DbNotConfiguredError } from "@/lib/db";

export function handleApiError(err: unknown) {
  if (err instanceof DbNotConfiguredError) {
    return NextResponse.json({ error: err.message }, { status: 503 });
  }
  console.error("[NimbusLab API Error]", err);
  const message =
    err instanceof Error ? err.message : "An unexpected server error occurred";
  return NextResponse.json({ error: message }, { status: 500 });
}
