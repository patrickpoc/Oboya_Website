import { NextResponse } from "next/server";
import { isValidBearer } from "@/lib/crm/bearer";
import { processOutboxBatch } from "@/lib/integrations/outbox.server";

export const maxDuration = 60;

export async function GET(request: Request) {
  if (!isValidBearer(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json({ ok: true, ...(await processOutboxBatch(25)) });
  } catch {
    console.error("Integration outbox cron failed");
    return NextResponse.json({ error: "Outbox failed" }, { status: 500 });
  }
}
