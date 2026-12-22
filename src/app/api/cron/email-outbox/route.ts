import { NextResponse } from "next/server";
import { cronUnauthorized } from "@/lib/security/cron-auth";
import { runEmailOutbox } from "@/lib/email/outbox.server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  const denied = cronUnauthorized(request);
  if (denied) return denied;
  try {
    const result = await runEmailOutbox();
    console.info("[email-outbox]", result);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("Email outbox failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Outbox failed" }, { status: 500 });
  }
}
