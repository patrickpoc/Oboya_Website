import { z } from "zod";
import { accountClientKey, accountFail, accountJson, readAccountBody } from "@/lib/account/api.server";
import { captchaTokenFor, isCaptchaError } from "@/lib/security/auth-captcha.server";
import { authRateLimited } from "@/lib/security/auth-rate-limit.server";
import { isValidEmail } from "@/lib/security/email";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createStatelessAuthClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const WINDOW = 10 * 60_000;
const schema = z.object({
  email: z.string().trim().toLowerCase().max(254).refine(isValidEmail),
  locale: z.enum(["en", "pt-BR", "es", "zh-CN"]).default("en"),
  captchaToken: z.string().max(4096).optional(),
});

/**
 * Sends the customer e-mail code (create account, sign in with code, forgot password, resend). Supabase Auth CAPTCHA
 * is ON: the Turnstile token is forwarded to GoTrue, which verifies it (we never verify it here: single-use).
 * Shared (DB) limits per IP and per e-mail. Enumeration-safe: any outcome other than rate limit / captcha / bad input
 * answers the same `{ ok: true }`.
 */
export async function POST(request: Request) {
  if (!isSupabaseConfigured()) return accountFail("unavailable", 503);
  const read = await readAccountBody(request);
  if (read.res) return read.res;
  const ip = accountClientKey(request);
  if (await authRateLimited("send-code-ip", ip, 20, WINDOW)) return accountFail("rateLimited", 429);
  const parsed = schema.safeParse(read.body);
  if (!parsed.success) return accountFail("invalid", 400);
  const { email, locale } = parsed.data;
  const captcha = captchaTokenFor(parsed.data.captchaToken);
  if (!captcha.ok) return accountFail("captcha", 400);
  if (await authRateLimited("send-code-email", email, 5, WINDOW)) return accountFail("rateLimited", 429);

  try {
    const { error } = await createStatelessAuthClient().auth.signInWithOtp({
      email,
      options: { shouldCreateUser: true, data: { locale }, captchaToken: captcha.token },
    });
    if (error?.status === 429) return accountFail("rateLimited", 429);
    if (isCaptchaError(error)) return accountFail("captcha", 400);
  } catch {
    /* uniform answer below */
  }
  return accountJson({ ok: true });
}
