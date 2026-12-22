import { NextResponse } from "next/server";
import { cronUnauthorized } from "@/lib/security/cron-auth";
import { createServiceClient, isServiceRoleConfigured } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const RETENTION_DAYS = 30;

export async function GET(request: Request) {
  const denied = cronUnauthorized(request);
  if (denied) return denied;
  try {
    if (!isServiceRoleConfigured()) throw new Error("Service role unavailable");
    const cutoff = new Date(Date.now() - RETENTION_DAYS * 86_400_000).toISOString();
    const db = createServiceClient();
    const expired = await db.from("company_invites").delete({ count: "exact" })
      .is("accepted_at", null).lt("expires_at", cutoff);
    const accepted = await db.from("company_invites").delete({ count: "exact" }).lt("accepted_at", cutoff);
    if (expired.error || accepted.error) throw new Error("delete failed");
    const removed = (expired.count ?? 0) + (accepted.count ?? 0);
    console.info("[purge-customer-invites]", { removed });
    return NextResponse.json({ ok: true, removed });
  } catch (error) {
    console.error("Invite purge failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Purge failed" }, { status: 500 });
  }
}
