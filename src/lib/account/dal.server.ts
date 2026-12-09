import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { defaultLocale } from "@/i18n/routing";
import { isLocale } from "@/lib/security/account-next";
import type { CustomerProfile } from "@/lib/account/types";

export type CustomerResolution =
  | { status: "ok"; user: User; profile: CustomerProfile }
  /** Signed in as a customer-to-be: auth user without customer_profiles (bootstrap pending). */
  | { status: "no_profile"; user: User }
  | { status: "staff"; user: User }
  | { status: "anonymous" };

/**
 * Resolves the caller. Always getUser() (validates the JWT with Supabase), never getSession().
 * Staff = active-or-not cms_user_profiles row or app_metadata.account_type 'staff'.
 */
export const resolveCustomer = cache(async (): Promise<CustomerResolution> => {
  // Unconfigured / offline Supabase: nobody can be signed in (pages redirect to login, APIs answer 401).
  if (!isSupabaseConfigured()) return { status: "anonymous" };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  const user = data?.user;
  if (error || !user) return { status: "anonymous" };

  if (user.app_metadata?.account_type === "staff") return { status: "staff", user };
  const { data: staff } = await supabase.from("cms_user_profiles").select("id").eq("id", user.id).maybeSingle();
  if (staff) return { status: "staff", user };

  const { data: row } = await supabase
    .from("customer_profiles")
    .select("id,country_code,full_name,phone_e164,job_title,locale,status,notify_order_updates,notify_messages,marketing_opt_in")
    .eq("id", user.id)
    .eq("status", "active")
    .maybeSingle();
  if (!row) return { status: "no_profile", user };

  return {
    status: "ok",
    user,
    profile: {
      id: row.id,
      countryCode: row.country_code,
      fullName: row.full_name,
      phoneE164: row.phone_e164,
      jobTitle: row.job_title,
      locale: row.locale,
      status: row.status,
      notifyOrderUpdates: row.notify_order_updates,
      notifyMessages: row.notify_messages,
      marketingOptIn: row.marketing_opt_in,
    },
  };
});

export type CustomerApiResult =
  | { ok: true; user: User; profile: CustomerProfile }
  | { ok: false; status: 401 | 403; error: "auth_required" | "staff_account" | "no_profile" };

/** For route handlers: map the resolution to an HTTP-friendly result. */
export async function requireCustomerApi(): Promise<CustomerApiResult> {
  const r = await resolveCustomer();
  if (r.status === "ok") return { ok: true, user: r.user, profile: r.profile };
  if (r.status === "staff") return { ok: false, status: 403, error: "staff_account" };
  if (r.status === "no_profile") return { ok: false, status: 403, error: "no_profile" };
  return { ok: false, status: 401, error: "auth_required" };
}

/** For RSC pages: redirects anonymous/incomplete sessions to login; staff to the staff-account notice. */
export async function requireCustomer(locale: string, next?: string) {
  const loc = isLocale(locale) ? locale : defaultLocale;
  const r = await resolveCustomer();
  if (r.status === "ok") return r;
  const qs = new URLSearchParams();
  if (r.status === "staff") qs.set("error", "staff_account");
  else if (next) qs.set("next", next);
  const q = qs.toString();
  redirect(`/${loc}/account/login${q ? `?${q}` : ""}`);
}
