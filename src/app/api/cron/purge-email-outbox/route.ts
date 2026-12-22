import { NextResponse } from "next/server";
import { cronUnauthorized } from "@/lib/security/cron-auth";
import { createServiceClient, isServiceRoleConfigured } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const SENT_DAYS = 30;
const OTHER_DAYS = 90;
const ago = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();

export async function GET(request: Request) {
  const denied = cronUnauthorized(request);
  if (denied) return denied;
  try {
    if (!isServiceRoleConfigured()) throw new Error("Service role unavailable");
    const db = createServiceClient();
    const sent = await db.from("customer_email_outbox").delete({ count: "exact" })
      .eq("status", "sent").lt("sent_at", ago(SENT_DAYS));
    const other = await db.from("customer_email_outbox").delete({ count: "exact" })
      .in("status", ["failed", "cancelled"]).lt("updated_at", ago(OTHER_DAYS));
    if (sent.error || other.error) throw new Error("delete failed");
    const removed = (sent.count ?? 0) + (other.count ?? 0);
    console.info("[purge-email-outbox]", { removed });
    return NextResponse.json({ ok: true, removed });
  } catch (error) {
    console.error("Email outbox purge failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Purge failed" }, { status: 500 });
  }
}
