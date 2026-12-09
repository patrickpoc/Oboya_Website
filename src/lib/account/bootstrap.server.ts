import "server-only";

import type { SupabaseClient, User } from "@supabase/supabase-js";
import { WORLD_COUNTRIES } from "@/lib/contact/world-countries";
import { hashClientIpKeyed } from "@/lib/security/client-ip";
import { PRIVACY_NOTICE_VERSION } from "@/lib/security/privacy-notice";
import { createServiceClient } from "@/lib/supabase/admin";

export type BootstrapResult =
  | { ok: true; created: boolean; linked: number }
  | { ok: false; status: 403 | 409 | 503; error: "forbidden" | "staff_account" | "unavailable" };

const LOCALE_COUNTRY: Record<string, string> = { "pt-BR": "BR", "zh-CN": "CN", es: "ES", en: "US" };

export const defaultCountryForLocale = (locale: string) => LOCALE_COUNTRY[locale] ?? "US";

/** Country from a validated candidate, else the locale default. Never trust the raw value. */
export function resolveCountry(candidate: unknown, locale: string): string {
  const c = typeof candidate === "string" ? candidate.toUpperCase() : "";
  return WORLD_COUNTRIES.some((w) => w.code === c) ? c : defaultCountryForLocale(locale);
}

/**
 * Shared by OTP, password and OAuth sign-ins: identity guard (staff e-mails are refused), customer_profiles row,
 * app_metadata.account_type=customer (service role only), privacy consent on first creation, history linking.
 * `supabase` is the caller's session client (consent RPC runs as the user).
 */
export async function bootstrapCustomer(
  supabase: SupabaseClient,
  user: User,
  opts: { country: string; locale: string; ipKey: string }
): Promise<BootstrapResult> {
  const admin = createServiceClient();
  const meta = user.app_metadata?.account_type;
  if (meta === "staff") return { ok: false, status: 409, error: "staff_account" };
  const { data: identity, error: idErr } = await admin.rpc("account_identity_for_email", { p_email: user.email ?? "" });
  if (idErr) return { ok: false, status: 503, error: "unavailable" };
  if (identity === "staff") return { ok: false, status: 409, error: "staff_account" };

  const { data: existing } = await admin.from("customer_profiles").select("id,status").eq("id", user.id).maybeSingle();
  if (existing && existing.status !== "active") return { ok: false, status: 403, error: "forbidden" };

  let created = false;
  if (!existing) {
    const { error } = await admin.from("customer_profiles").insert({
      id: user.id,
      country_code: opts.country,
      locale: opts.locale,
      first_login_at: new Date().toISOString(),
    });
    if (error) {
      return error.message.includes("account_type_conflict")
        ? { ok: false, status: 409, error: "staff_account" }
        : { ok: false, status: 503, error: "unavailable" };
    }
    created = true;
  }
  if (meta !== "customer") {
    const { error } = await admin.auth.admin.updateUserById(user.id, {
      app_metadata: { ...user.app_metadata, account_type: "customer" },
    });
    if (error) return { ok: false, status: 503, error: "unavailable" };
  }

  if (created) {
    let ipHash: string | null = null;
    try { ipHash = hashClientIpKeyed(opts.ipKey); } catch { /* consent is still recorded */ }
    await supabase.rpc("customer_record_consent", {
      p_kind: "privacy", p_version: PRIVACY_NOTICE_VERSION, p_granted: true, p_ip_hash: ipHash,
    });
  }
  const { data: linked } = await admin.rpc("customer_link_history", { p_user_id: user.id });
  return { ok: true, created, linked: typeof linked === "number" ? linked : 0 };
}
