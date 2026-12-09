import { accountFail, accountJson } from "@/lib/account/api.server";
import { dbFail, guardCompanyWrite } from "@/lib/account/company-api.server";
import { auditAccount, mapAddressRow, refreshCompleteness } from "@/lib/account/company.server";
import { parseAddressInput } from "@/lib/account/company.shared";

export const dynamic = "force-dynamic";

const MAX_ADDRESSES = 20;

/** Adds an address in the company country's format. Buyers and above. The first billing address becomes the default. */
export async function POST(request: Request) {
  const g = await guardCompanyWrite(request, { bucket: "address-write", roles: ["owner", "admin", "buyer"] });
  if (g.res) return g.res;
  const { ctx } = g;
  const company = ctx.membership.company;

  const parsed = parseAddressInput(company.countryCode, ctx.body);
  if (!parsed.ok) return accountFail("validation", 400, { fields: parsed.fields });

  const { data: existing, error: listErr } = await ctx.supabase
    .from("customer_addresses").select("kind,is_default_billing,is_default_shipping").eq("company_id", company.id);
  if (listErr) return dbFail(listErr);
  if ((existing ?? []).length >= MAX_ADDRESSES) return accountFail("limit", 409);
  const value = { ...parsed.value };
  if (value.kind !== "shipping" && !(existing ?? []).some((a) => a.is_default_billing)) value.is_default_billing = true;
  if (value.kind !== "billing" && !(existing ?? []).some((a) => a.is_default_shipping)) value.is_default_shipping = true;

  const { data, error } = await ctx.supabase
    .from("customer_addresses").insert({ ...value, company_id: company.id }).select("*").single();
  if (error) return dbFail(error);
  void auditAccount({ userId: ctx.user.id, companyId: company.id, action: "address.create", targetType: "address", targetId: data.id, ipKey: ctx.ipKey });
  const completeness = await refreshCompleteness(ctx.supabase, ctx.profile, ctx.user.id, company.id);
  return accountJson({ ok: true, address: mapAddressRow(data), completeness }, 201);
}
