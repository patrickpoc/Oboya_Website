import { NextResponse } from "next/server";
import { cronUnauthorized } from "@/lib/security/cron-auth";
import { createServiceClient, isServiceRoleConfigured } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const BATCH = 50;

/** Retries auth.users deletion for accounts anonymized by customer_delete_account whose auth user is still there. */
export async function GET(request: Request) {
  const denied = cronUnauthorized(request);
  if (denied) return denied;
  try {
    if (!isServiceRoleConfigured()) throw new Error("Service role unavailable");
    const db = createServiceClient();
    const { data, error } = await db.from("customer_profiles").select("id").eq("status", "deleted").order("updated_at", { ascending: true }).limit(BATCH);
    if (error) throw new Error("query failed");
    let removed = 0;
    let pending = 0;
    let failed = 0;
    for (const p of data ?? []) {
      const { data: found } = await db.auth.admin.getUserById(p.id);
      if (found?.user) {
        pending += 1;
        const { error: delError } = await db.auth.admin.deleteUser(p.id);
        if (delError) failed += 1;
        else removed += 1;
      }
      // Rotate the batch (oldest updated_at first) so rows whose auth user is already gone never starve the rest.
      await db.from("customer_profiles").update({ updated_at: new Date().toISOString() }).eq("id", p.id);
    }
    console.info("[retry-auth-deletion]", { pending, removed, failed });
    return NextResponse.json({ ok: true, pending, removed, failed });
  } catch (error) {
    console.error("Auth deletion retry failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Retry failed" }, { status: 500 });
  }
}
