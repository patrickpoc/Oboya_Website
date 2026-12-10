import { z } from "zod";
import { accountFail, accountJson } from "@/lib/account/api.server";
import { adminAuthGate } from "@/lib/cms/server/admin-auth-gate.server";
import { captchaTokenFor, isCaptchaError } from "@/lib/security/auth-captcha.server";
import { authRateLimited } from "@/lib/security/auth-rate-limit.server";
import { publicSiteOrigin } from "@/lib/security/site-origin";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const schema = z.object({
  email: z.string().trim().toLowerCase().min(3).max(254),
  captchaToken: z.string().max(4096).optional(),
});

/**
 * Admin reset-link request. The Turnstile token is forwarded to Supabase Auth CAPTCHA. `redirectTo` comes from
 * NEXT_PUBLIC_SITE_URL (request origin only off-hosting), never the Host header. Enumeration-safe: always
 * `{ ok: true }` unless rate limited, captcha failed or input invalid. The cookie-bound client stores the PKCE
 * verifier the reset page needs.
 */
export async function POST(request: Request) {
  const gate = await adminAuthGate(request, "cms-forgot", 10);
  if ("res" in gate) return gate.res;
  const parsed = schema.safeParse(gate.body);
  if (!parsed.success) return accountFail("invalid", 400);
  const { email } = parsed.data;
  const captcha = captchaTokenFor(parsed.data.captchaToken);
  if (!captcha.ok) return accountFail("captcha", 400);
  if (await authRateLimited("cms-forgot-email", email, 3, 10 * 60_000)) return accountFail("rateLimited", 429);
  const origin = publicSiteOrigin(request);
  if (!origin) return accountFail("unavailable", 503);

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${origin}/admin/reset-password`,
      captchaToken: captcha.token,
    });
    if (error?.status === 429) return accountFail("rateLimited", 429);
    if (isCaptchaError(error)) return accountFail("captcha", 400);
  } catch {
    /* uniform answer below */
  }
  return accountJson({ ok: true });
}
