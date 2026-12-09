import { z } from "zod";
import { accountClientKey, accountFail, accountJson, accountRateLimited } from "@/lib/account/api.server";
import { bootstrapCustomer, resolveCountry } from "@/lib/account/bootstrap.server";
import { markHasPassword, passwordGate } from "@/lib/account/password-api.server";
import { isValidEmail } from "@/lib/security/email";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const schema = z.object({
  email: z.string().trim().toLowerCase().max(254).refine(isValidEmail),
  password: z.string().min(1).max(1024),
  locale: z.enum(["en", "pt-BR", "es", "zh-CN"]).default("en"),
  captchaToken: z.string().max(4096).optional(),
});

/** One generic `invalid` answer for unknown e-mail, wrong password and unconfirmed account. */
export async function POST(request: Request) {
  const gate = await passwordGate(request, "pw-signin", 30);
  if ("res" in gate) return gate.res;
  const parsed = schema.safeParse(gate.body);
  if (!parsed.success) return accountFail("invalid", 401);
  const { email, password, locale, captchaToken } = parsed.data;
  if (accountRateLimited("pw-signin-email", email, 8, 10 * 60_000)) return accountFail("rateLimited", 429);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
    ...(captchaToken ? { options: { captchaToken } } : {}),
  });
  if (error?.status === 429) return accountFail("rateLimited", 429);
  if (error || !data.user) return accountFail("invalid", 401);

  const r = await bootstrapCustomer(supabase, data.user, {
    country: resolveCountry(data.user.user_metadata?.country, locale),
    locale,
    ipKey: accountClientKey(request),
  });
  if (!r.ok) {
    await supabase.auth.signOut();
    return accountFail(r.error, r.status);
  }
  // A working password proves one exists: covers passwords set before has_password was tracked.
  if (data.user.app_metadata?.has_password !== true) {
    await markHasPassword(data.user.id, { ...data.user.app_metadata, account_type: "customer" });
  }
  return accountJson({ ok: true, created: r.created });
}
