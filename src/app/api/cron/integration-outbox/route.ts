import { NextResponse } from "next/server";
import { cronUnauthorized } from "@/lib/security/cron-auth";
import { processOutboxBatch } from "@/lib/integrations/outbox.server";

export const maxDuration = 60;

export async function GET(request: Request) {
  const denied = cronUnauthorized(request);
  if (denied) return denied;
  try {
    return NextResponse.json({ ok: true, ...(await processOutboxBatch(25)) });
  } catch {
    console.error("Integration outbox cron failed");
    return NextResponse.json({ error: "Outbox failed" }, { status: 500 });
  }
}
