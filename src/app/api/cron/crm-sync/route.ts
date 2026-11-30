import { NextResponse } from "next/server";
import { isValidBearer } from "@/lib/crm/bearer";
import { isCrmForwardingConfigured, syncPendingCrmBatch } from "@/lib/crm/forward.server";

export const maxDuration = 60;

export async function GET(request: Request) {
  if (!isValidBearer(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isCrmForwardingConfigured()) {
    return NextResponse.json({ ok: true, disabled: true });
  }
  try {
    const result = await syncPendingCrmBatch({ limit: 25, maxAttempts: 8 });
    return NextResponse.json({ ok: true, ...result });
  } catch {
    console.error("CRM sync cron failed");
    return NextResponse.json({ error: "Sync failed" }, { status: 500 });
  }
}
