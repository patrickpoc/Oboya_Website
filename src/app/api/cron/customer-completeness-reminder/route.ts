import { NextResponse } from "next/server";
import { cronUnauthorized } from "@/lib/security/cron-auth";
import { createServiceClient, isServiceRoleConfigured } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

import { pickActiveMembership } from "@/lib/account/checkout.server";
import { completenessFocus, profileCompleteness } from "@/lib/account/countries";
import type { CustomerProfile } from "@/lib/account/types";
import { enqueueEmail } from "@/lib/email/enqueue.server";

const BATCH = 50;

export async function GET(request: Request) {
  const denied = cronUnauthorized(request);
  if (denied) return denied;
  try {
    if (!isServiceRoleConfigured()) throw new Error("Service role unavailable");
    const db = createServiceClient();
    const cutoff = new Date(Date.now() - 24 * 3_600_000).toISOString();
    const { data: profiles, error } = await db.from("customer_profiles")
      .select("id, country_code, full_name, phone_e164, locale")
      .eq("status", "active").is("completeness_email_sent_at", null).lt("created_at", cutoff).limit(BATCH);
    if (error) throw new Error("query failed");

    let queued = 0;
    for (const p of profiles ?? []) {
      const member = await pickActiveMembership(db, p.id);
      const company = member?.company ?? null;
      // Company data is the owners'/admins' job; buyers and viewers are not nagged about it.
      if (member && member.role !== "owner" && member.role !== "admin") {
        await db.from("customer_profiles").update({ completeness_email_sent_at: new Date().toISOString() }).eq("id", p.id);
        continue;
      }
      const { data: rows } = company
        ? await db.from("customer_addresses").select("kind,line1,city,state_code,postal_code,district,country_code").eq("company_id", company.id)
        : { data: [] };
      const addresses = (rows ?? []).map((r) => ({
        kind: r.kind, line1: r.line1, city: r.city, stateCode: r.state_code, postalCode: r.postal_code,
        district: r.district, countryCode: r.country_code,
      }));
      const completeness = profileCompleteness(
        { countryCode: p.country_code, fullName: p.full_name, phoneE164: p.phone_e164 } as Pick<CustomerProfile, "countryCode" | "fullName" | "phoneE164">,
        company, addresses
      );
      // Mark as handled either way so complete profiles are not re-evaluated every run.
      await db.from("customer_profiles").update({ completeness_email_sent_at: new Date().toISOString() }).eq("id", p.id);
      if (completeness.complete) continue;
      const { data: u } = await db.auth.admin.getUserById(p.id);
      if (!u.user?.email) continue;
      const res = await enqueueEmail({
        to: u.user.email, toUserId: p.id, locale: p.locale, template: "completeProfile",
        params: { missing: completeness.missing, path: `/account/company?focus=${completenessFocus(completeness.missing) ?? ""}` },
        dedupeKey: `completeness:${p.id}`,
      });
      if (res.ok && res.queued) queued++;
    }
    console.info("[customer-completeness-reminder]", { checked: profiles?.length ?? 0, queued });
    return NextResponse.json({ ok: true, checked: profiles?.length ?? 0, queued });
  } catch (error) {
    console.error("Completeness reminder failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Reminder failed" }, { status: 500 });
  }
}
