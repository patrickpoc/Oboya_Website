import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { isServiceRoleConfigured } from "@/lib/supabase/admin";
import { defaultLocale } from "@/i18n/routing";
import { isLocale, safeAccountNext } from "@/lib/security/account-next";
import { getAccountAuthFlags } from "@/lib/account/authFlags.server";
import { bootstrapCustomer, resolveCountry } from "@/lib/account/bootstrap.server";
import { accountClientKey } from "@/lib/account/api.server";
import { auditAccount } from "@/lib/account/company.server";
import type { User } from "@supabase/supabase-js";

const truthy = (v: unknown) => v === true || v === "true" || v === 1 || v === "1";

/**
 * Whether the provider vouches for the e-mail. Google: `email_verified` claim. Microsoft/Entra: the `email` claim is
 * user-editable in many tenants, so `email_verified` is not trusted; only `xms_edov` (email domain owner verified)
 * counts. Supabase keeps the raw claims in the identity's identity_data.
 */
export function isOAuthEmailVerified(user: User, provider: string): boolean {
  const claims = (user.identities?.find((i) => i.provider === provider)?.identity_data ?? {}) as Record<string, unknown>;
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  if (provider === "azure") return truthy(claims.xms_edov) || truthy(meta.xms_edov);
  return truthy(claims.email_verified) || truthy(meta.email_verified);
}

/**
 * PKCE / OAuth / password-reset / sign-up-confirmation return for shop customers. Admin uses /auth/callback.
 * Every session that lands here goes through the same bootstrap as OTP (identity guard, account_type=customer,
 * consent on first creation). OAuth providers are honoured only while their flag is on and the e-mail is verified.
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const nextParam = searchParams.get("next");
  const first = nextParam?.split("/")[1];
  const cookieLocale = /(?:^|;\s*)NEXT_LOCALE=([^;]+)/.exec(request.headers.get("cookie") ?? "")?.[1];
  const locale = isLocale(first) ? first : isLocale(cookieLocale) ? cookieLocale : defaultLocale;
  const code = searchParams.get("code");
  const loginError = (e: string) => {
    const res = NextResponse.redirect(new URL(`/${locale}/account/login?error=${e}`, origin));
    res.headers.set("Cache-Control", "no-store");
    return res;
  };

  if (code && isSupabaseConfigured()) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const { data } = await supabase.auth.getUser();
      const user = data?.user;
      if (!user || !isServiceRoleConfigured()) {
        await supabase.auth.signOut();
        return loginError("auth");
      }

      const provider = user.app_metadata?.provider;
      const flags = getAccountAuthFlags();
      const oauth = provider === "google" || provider === "azure";
      const providerOff = (provider === "google" && !flags.google) || (provider === "azure" && !flags.microsoft);
      const unverified = oauth && !isOAuthEmailVerified(user, provider);
      if (providerOff || unverified) {
        await supabase.auth.signOut();
        return loginError("auth");
      }

      // Confirmed e-mail change (link sent by /api/account/profile/email): revoke every other session.
      if (searchParams.get("type") === "email_change") {
        await supabase.auth.signOut({ scope: "others" });
        void auditAccount({ userId: user.id, companyId: null, action: "profile.email_changed", meta: { sessionsRevoked: true }, ipKey: accountClientKey(request) });
      }

      const r = await bootstrapCustomer(supabase, user, {
        country: resolveCountry(user.user_metadata?.country, locale),
        locale,
        ipKey: accountClientKey(request),
      });
      if (!r.ok) {
        await supabase.auth.signOut();
        return loginError(r.error === "staff_account" ? "staff_account" : "auth");
      }
      const res = NextResponse.redirect(new URL(safeAccountNext(nextParam, locale), origin));
      res.headers.set("Cache-Control", "no-store");
      return res;
    }
  }
  return loginError("auth");
}
