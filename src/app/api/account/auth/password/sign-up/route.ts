import { z } from "zod";
import { accountFail, accountJson, accountRateLimited } from "@/lib/account/api.server";
import { resolveCountry } from "@/lib/account/bootstrap.server";
import { passwordGate } from "@/lib/account/password-api.server";
import { checkPassword } from "@/lib/account/password.server";
import { isValidEmail } from "@/lib/security/email";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const schema = z.object({
  email: z.string().trim().toLowerCase().max(254).refine(isValidEmail),
  password: z.string().max(1024),
  country: z.string().length(2).optional(),
  locale: z.enum(["en", "pt-BR", "es", "zh-CN"]).default("en"),
  captchaToken: z.string().max(4096).optional(),
});

/**
 * Enumeration-safe: an existing e-mail and a new one get the same `{ ok: true, confirm: true }` answer
 * (keep "Confirm e-mail" ON in Supabase). Only password-quality errors are specific.
 */
export async function POST(request: Request) {
  const gate = await passwordGate(request, "pw-signup", 10);
  if ("res" in gate) return gate.res;
  const parsed = schema.safeParse(gate.body);
  if (!parsed.success) return accountFail("validation", 400);
  const { email, password, locale, captchaToken } = parsed.data;
  if (accountRateLimited("pw-signup-email", email, 5, 60 * 60_000)) return accountFail("rateLimited", 429);

  const problem = await checkPassword(password);
  if (problem) return accountFail("weakPassword", 400, { reason: problem });

  const country = resolveCountry(parsed.data.country, locale);
  const supabase = await createClient();
  const origin = new URL(request.url).origin;
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${origin}/auth/account/callback?next=${encodeURIComponent(`/${locale}/account`)}`,
      data: { country },
      ...(captchaToken ? { captchaToken } : {}),
    },
  });
  if (error?.status === 429) return accountFail("rateLimited", 429);
  if (error?.status === 400 && /password/i.test(error.message)) return accountFail("weakPassword", 400, { reason: "breached" });

  // Auto-confirm (Supabase returned a session) is a misconfiguration: confirmation is mandatory, so never bootstrap
  // an unverified e-mail; drop the session and report the service as unavailable.
  if (!error && data.session) {
    await supabase.auth.signOut();
    return accountFail("unavailable", 503);
  }
  return accountJson({ ok: true, confirm: true });
}
