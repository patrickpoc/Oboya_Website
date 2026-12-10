import { z } from "zod";
import type { User } from "@supabase/supabase-js";
import { accountFail, accountJson } from "@/lib/account/api.server";
import { adminAuthGate } from "@/lib/cms/server/admin-auth-gate.server";
import { captchaTokenFor, isCaptchaError } from "@/lib/security/auth-captcha.server";
import { authRateLimited } from "@/lib/security/auth-rate-limit.server";
import { createServiceClient, isServiceRoleConfigured } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const schema = z.object({
  email: z.string().trim().toLowerCase().min(3).max(254),
  password: z.string().min(1).max(1024),
  captchaToken: z.string().max(4096).optional(),
});

/** Staff = an active cms_user_profiles row (service-role read) or app_metadata.account_type === "staff". */
async function isActiveStaff(user: User): Promise<boolean> {
  if (user.app_metadata?.account_type === "staff") return true;
  if (!isServiceRoleConfigured()) return false;
  try {
    const { data, error } = await createServiceClient()
      .from("cms_user_profiles")
      .select("status")
      .eq("id", user.id)
      .maybeSingle();
    return !error && (data as { status?: string } | null)?.status === "active";
  } catch {
    return false;
  }
}

/**
 * Admin password sign-in. The Turnstile token is forwarded to Supabase Auth CAPTCHA; the cookie-bound client sets the
 * session cookie. Only staff keep the session: a customer/inactive account is signed out (local scope) and gets the
 * same generic `invalid` answer as a bad credential. MFA (CMS_REQUIRE_MFA) is still enforced per request by
 * requireCmsAuth.
 */
export async function POST(request: Request) {
  const gate = await adminAuthGate(request, "cms-signin", 30);
  if ("res" in gate) return gate.res;
  const parsed = schema.safeParse(gate.body);
  if (!parsed.success) return accountFail("invalid", 401);
  const { email, password } = parsed.data;
  const captcha = captchaTokenFor(parsed.data.captchaToken);
  if (!captcha.ok) return accountFail("captcha", 400);
  if (await authRateLimited("cms-signin-email", email, 8, 10 * 60_000)) return accountFail("rateLimited", 429);

  const supabase = await createClient();
  // Drop any previous session (this browser only) before signing in as this account.
  await supabase.auth.signOut({ scope: "local" }).catch(() => {});
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
    options: { captchaToken: captcha.token },
  });
  if (error?.status === 429) return accountFail("rateLimited", 429);
  if (isCaptchaError(error)) return accountFail("captcha", 400);
  if (error || !data.user) return accountFail("invalid", 401);

  if (!(await isActiveStaff(data.user))) {
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    return accountFail("invalid", 401);
  }

  const mustChangePassword =
    data.user.user_metadata?.must_change_password === true || data.user.app_metadata?.must_change_password === true;
  return accountJson({ ok: true, mustChangePassword });
}
