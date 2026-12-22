import { z } from "zod";
import { accountFail, accountJson } from "@/lib/account/api.server";
import { authRateLimited } from "@/lib/security/auth-rate-limit.server";
import { requireCustomerApi } from "@/lib/account/dal.server";
import { markHasPassword, passwordGate } from "@/lib/account/password-api.server";
import { isRecentLogin } from "@/lib/account/privacy.shared";
import { auditAccount } from "@/lib/account/company.server";
import { accountClientKey } from "@/lib/account/api.server";
import { checkPassword } from "@/lib/account/password.server";
import { captchaTokenFor, isCaptchaError } from "@/lib/security/auth-captcha.server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const schema = z.object({ password: z.string().max(1024), currentPassword: z.string().max(1024).optional(), captchaToken: z.string().max(4096).optional() });

export async function POST(request: Request) {
  const gate = await passwordGate(request, "pw-change", 20);
  if ("res" in gate) return gate.res;
  const customer = await requireCustomerApi();
  if (!customer.ok) return accountFail(customer.error, customer.status);
  if (await authRateLimited("pw-change-user", customer.user.id, 5, 60 * 60_000)) return accountFail("rateLimited", 429);
  if (!isRecentLogin(customer.user.last_sign_in_at)) return accountFail("reauth_required", 403);
  const parsed = schema.safeParse(gate.body);
  if (!parsed.success) return accountFail("validation", 400);

  const problem = await checkPassword(parsed.data.password);
  if (problem) return accountFail("weakPassword", 400, { reason: problem });

  const supabase = await createClient();
  // A stolen session must not be able to take over the account: when a password already exists, prove it.
  // Only app_metadata (service-role written) is trusted. The check is a password grant, so it carries the CAPTCHA token.
  if (customer.user.app_metadata?.has_password === true) {
    if (!parsed.data.currentPassword) return accountFail("current_required", 400);
    const captcha = captchaTokenFor(parsed.data.captchaToken);
    if (!captcha.ok) return accountFail("captcha", 400);
    if (await authRateLimited("pw-change-verify", customer.user.id, 5, 10 * 60_000)) return accountFail("rateLimited", 429);
    const { error: verifyError } = await supabase.auth.signInWithPassword({
      email: customer.user.email ?? "",
      password: parsed.data.currentPassword,
      options: { captchaToken: captcha.token },
    });
    if (verifyError?.status === 429) return accountFail("rateLimited", 429);
    if (isCaptchaError(verifyError)) return accountFail("captcha", 400);
    if (verifyError) return accountFail("current_incorrect", 400);
  }
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (error.status === 429) return accountFail("rateLimited", 429);
    return error.status === 422 || error.status === 400 ? accountFail("weakPassword", 400, { reason: "breached" }) : accountFail("unavailable", 503);
  }
  await markHasPassword(customer.user.id, customer.user.app_metadata);
  // A password change must kill every other session (stolen cookie, forgotten device).
  await supabase.auth.signOut({ scope: "others" });
  void auditAccount({ userId: customer.user.id, companyId: null, action: "profile.password_changed", meta: { sessionsRevoked: true }, ipKey: accountClientKey(request) });
  return accountJson({ ok: true });
}
