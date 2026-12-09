import { accountFail, accountJson } from "@/lib/account/api.server";
import { auditAccount } from "@/lib/account/company.server";
import { getCountryRule } from "@/lib/account/countries";
import { parseProfileInput } from "@/lib/account/profile.shared";
import { guardSelf } from "@/lib/account/self-api.server";

export const dynamic = "force-dynamic";

/** Personal data, e-mail language and message notifications. Country/marketing/status are protected by a DB trigger. */
export async function PATCH(request: Request) {
  const g = await guardSelf(request, { bucket: "profile-update", max: 30, windowMs: 10 * 60_000 });
  if (g.res) return g.res;
  const { ctx } = g;
  const parsed = parseProfileInput(getCountryRule(ctx.profile.countryCode), ctx.body);
  if (!parsed.ok) return accountFail("validation", 400, { fields: parsed.fields });

  if (Object.keys(parsed.value).length === 0) return accountJson({ ok: true });
  const { data, error } = await ctx.supabase.from("customer_profiles").update(parsed.value).eq("id", ctx.user.id).select("id").maybeSingle();
  if (error || !data) return accountFail("unavailable", 503);
  void auditAccount({ userId: ctx.user.id, companyId: null, action: "profile.update", meta: { fields: Object.keys(parsed.value) }, ipKey: ctx.ipKey });
  return accountJson({ ok: true });
}
