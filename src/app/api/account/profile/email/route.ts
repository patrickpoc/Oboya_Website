import { z } from "zod";
import { accountFail, accountJson } from "@/lib/account/api.server";
import { auditAccount } from "@/lib/account/company.server";
import { guardSelf } from "@/lib/account/self-api.server";
import { isLocale } from "@/lib/security/account-next";
import { isValidEmail } from "@/lib/security/email";
import { createServiceClient, isServiceRoleConfigured } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const schema = z.object({ email: z.string().trim().toLowerCase().max(254).refine(isValidEmail) });

/**
 * Starts Supabase's secure e-mail change: confirmation links go to both the old and the new address, and the
 * change only applies after both are confirmed. The e-mail is never written by us.
 */
export async function POST(request: Request) {
  const g = await guardSelf(request, { bucket: "email-change", max: 3, windowMs: 60 * 60_000 });
  if (g.res) return g.res;
  const { ctx } = g;
  const parsed = schema.safeParse(ctx.body);
  if (!parsed.success) return accountFail("validation", 400, { fields: ["email"] });
  const email = parsed.data.email;
  if (email === ctx.user.email?.toLowerCase()) return accountFail("same_email", 400);

  // A staff e-mail can never become a customer e-mail (the DB guard enforces it too).
  if (isServiceRoleConfigured()) {
    const { data } = await createServiceClient().rpc("account_identity_for_email", { p_email: email });
    // Generic answer: do not reveal that the address belongs to a staff/other account. Nothing is sent.
    if (data === "staff") {
      void auditAccount({ userId: ctx.user.id, companyId: null, action: "profile.email_change_blocked", ipKey: ctx.ipKey });
      return accountJson({ ok: true });
    }
  }

  const locale = isLocale(ctx.profile.locale) ? ctx.profile.locale : "en";
  const origin = new URL(request.url).origin;
  const { error } = await ctx.supabase.auth.updateUser(
    { email },
    { emailRedirectTo: `${origin}/auth/account/callback?type=email_change&next=${encodeURIComponent(`/${locale}/account/profile`)}` }
  );
  if (error) return accountFail(error.status === 429 ? "rateLimited" : "unavailable", error.status === 429 ? 429 : 503);
  void auditAccount({ userId: ctx.user.id, companyId: null, action: "profile.email_change_requested", ipKey: ctx.ipKey });
  return accountJson({ ok: true });
}
