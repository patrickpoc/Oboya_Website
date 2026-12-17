import { NextResponse } from "next/server";
import { isValidBearer } from "@/lib/crm/bearer";
import { createServiceClient, isServiceRoleConfigured } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const RETENTION_DAYS = 90;

export async function GET(request: Request) {
  if (!isValidBearer(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    if (!isServiceRoleConfigured()) throw new Error("Service role unavailable");
    const cutoff = new Date(Date.now() - RETENTION_DAYS * 86_400_000).toISOString();
    const { count, error } = await createServiceClient()
      .from("payment_webhook_events")
      .delete({ count: "exact" })
      .lt("received_at", cutoff);
    if (error) throw new Error("delete failed");
    console.info("[purge-payment-webhooks]", { removed: count ?? 0 });
    return NextResponse.json({ ok: true, removed: count ?? 0 });
  } catch (error) {
    console.error("Payment webhook purge failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Purge failed" }, { status: 500 });
  }
}
