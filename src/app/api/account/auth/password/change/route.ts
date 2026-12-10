import { z } from "zod";
import { accountFail, accountJson } from "@/lib/account/api.server";
import { authRateLimited } from "@/lib/security/auth-rate-limit.server";
import { requireCustomerApi } from "@/lib/account/dal.server";
import { markHasPassword, passwordGate } from "@/lib/account/password-api.server";
import { isRecentLogin } from "@/lib/account/privacy.shared";
import { auditAccount } from "@/lib/account/company.server";
import { accountClientKey } from "@/lib/account/api.server";
import { checkPassword } from "@/lib/account/password.server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const schema = z.object({ password: z.string().max(1024) });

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
