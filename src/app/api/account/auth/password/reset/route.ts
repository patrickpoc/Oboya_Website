import { z } from "zod";
import { accountFail, accountJson, accountRateLimited } from "@/lib/account/api.server";
import { passwordGate } from "@/lib/account/password-api.server";
import { isValidEmail } from "@/lib/security/email";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const schema = z.object({
  email: z.string().trim().toLowerCase().max(254).refine(isValidEmail),
  locale: z.enum(["en", "pt-BR", "es", "zh-CN"]).default("en"),
  captchaToken: z.string().max(4096).optional(),
});

/** Always `{ ok: true }` for a well-formed e-mail (enumeration-safe). */
export async function POST(request: Request) {
  const gate = await passwordGate(request, "pw-reset", 10);
  if ("res" in gate) return gate.res;
  const parsed = schema.safeParse(gate.body);
  if (!parsed.success) return accountFail("validation", 400);
  const { email, locale, captchaToken } = parsed.data;
  if (accountRateLimited("pw-reset-email", email, 3, 60 * 60_000)) return accountJson({ ok: true });

  const supabase = await createClient();
  const next = encodeURIComponent(`/${locale}/account/profile/security`);
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${new URL(request.url).origin}/auth/account/callback?next=${next}`,
    ...(captchaToken ? { captchaToken } : {}),
  });
  return accountJson({ ok: true });
}
