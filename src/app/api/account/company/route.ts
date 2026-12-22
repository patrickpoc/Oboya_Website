import { authRateLimited } from "@/lib/security/auth-rate-limit.server";
import { z } from "zod";
import { accountClientKey, accountFail, accountJson, readAccountBody } from "@/lib/account/api.server";
import { getCountryRule, validatePhone } from "@/lib/account/countries";
import { normalizePhone } from "@/lib/account/countries/validators";
import { pickActiveMembership } from "@/lib/account/checkout.server";
import { requireCustomerApi } from "@/lib/account/dal.server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const text = (max: number) => z.string().trim().min(1).max(max);
const schema = z.object({
  fullName: text(200),
  phone: z.string().trim().max(32).optional().default(""),
  accountType: z.enum(["company", "individual"]),
  legalName: z.string().trim().max(200).optional().default(""),
});

/** Light profile step: name/phone on the profile + first (owned) company, validated against the country rule. */
export async function POST(request: Request) {
  if (!isSupabaseConfigured()) return accountFail("unavailable", 503);
  const read = await readAccountBody(request);
  if (read.res) return read.res;
  const auth = await requireCustomerApi();
  if (!auth.ok) return accountFail(auth.error, auth.status);
  if (await authRateLimited("company", `${auth.user.id}:${accountClientKey(request)}`, 20, 10 * 60_000)) return accountFail("rateLimited", 429);

  const parsed = schema.safeParse(read.body);
  if (!parsed.success) return accountFail("validation", 400);
  const { fullName, accountType } = parsed.data;
  const rule = getCountryRule(auth.profile.countryCode);
  if (!rule.accountTypes.includes(accountType)) return accountFail("validation", 400, { field: "accountType" });
  const legalName = accountType === "company" ? parsed.data.legalName : fullName;
  if (!legalName) return accountFail("validation", 400, { field: "legalName" });
  let phone: string | null = null;
  if (parsed.data.phone) {
    phone = normalizePhone(parsed.data.phone);
    if (!validatePhone(rule, phone)) return accountFail("validation", 400, { field: "phone" });
  }

  const supabase = await createClient();
  // Invitees (or anyone already in a company) only update their own profile; never create a second company.
  const member = await pickActiveMembership(supabase, auth.user.id);
  const { error: pErr } = await supabase
    .from("customer_profiles")
    .update(phone ? { full_name: fullName, phone_e164: phone } : { full_name: fullName })
    .eq("id", auth.user.id);
  if (pErr) return accountFail("unavailable", 503);
  if (member) return accountJson({ ok: true, companyId: member.company.id }, 200);

  const { data: id, error } = await supabase.rpc("customer_create_company", {
    p: { account_type: accountType, legal_name: legalName, phone_e164: phone, default_currency: rule.defaultCurrency },
  });
  if (error) {
    if (error.message.includes("company_already_exists")) return accountFail("company_exists", 409);
    return accountFail("unavailable", 503);
  }
  return accountJson({ ok: true, companyId: id }, 201);
}
