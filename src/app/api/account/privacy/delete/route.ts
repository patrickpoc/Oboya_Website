import { accountFail, accountJson } from "@/lib/account/api.server";
import { auditAccount } from "@/lib/account/company.server";
import { isRecentLogin } from "@/lib/account/privacy.shared";
import { guardSelf } from "@/lib/account/self-api.server";
import { enqueueEmail } from "@/lib/email/enqueue.server";
import { createServiceClient, isServiceRoleConfigured } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * Deletes the account: the caller must type their e-mail and have signed in within the last 15 minutes (otherwise
 * `reauth_required` and the UI asks for a fresh OTP). The RPC anonymizes data and blocks the last owner of a team;
 * orders/quote acceptances stay (legal retention); then the auth user is removed and sessions end.
 */
export async function POST(request: Request) {
  const g = await guardSelf(request, { bucket: "privacy-delete", max: 5, windowMs: 60 * 60_000 });
  if (g.res) return g.res;
  const { ctx } = g;
  if (!isServiceRoleConfigured()) return accountFail("unavailable", 503);
  const email = ctx.user.email?.toLowerCase() ?? "";
  const typed = typeof ctx.body.email === "string" ? ctx.body.email.trim().toLowerCase() : "";
  if (!email || typed !== email) return accountFail("email_mismatch", 400);
  if (!isRecentLogin(ctx.user.last_sign_in_at)) return accountFail("reauth_required", 403);

  const { error } = await ctx.supabase.rpc("customer_delete_account");
  if (error) {
    if ((error.message ?? "").includes("last_owner")) return accountFail("last_owner", 409);
    return accountFail(error.code === "42501" ? "forbidden" : "unavailable", error.code === "42501" ? 403 : 503);
  }

  const admin = createServiceClient();
  let removed = await admin.auth.admin.deleteUser(ctx.user.id);
  if (removed.error) removed = await admin.auth.admin.deleteUser(ctx.user.id);
  await auditAccount({
    userId: ctx.user.id, companyId: null, action: removed.error ? "account.delete_incomplete" : "account.delete", ipKey: ctx.ipKey,
  });
  // No toUserId: the user row is gone (and the RPC already cancelled their queued mail).
  await enqueueEmail({ to: email, template: "deleted", locale: ctx.profile.locale });
  await ctx.supabase.auth.signOut().catch(() => undefined);
  return accountJson({ ok: true });
}
