import { accountFail, accountJson } from "@/lib/account/api.server";
import { dbFail, guardCompanyWrite } from "@/lib/account/company-api.server";
import { auditAccount, mapAddressRow, refreshCompleteness } from "@/lib/account/company.server";
import { parseAddressInput } from "@/lib/account/company.shared";
import { isUuid } from "@/lib/account/orders.shared";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const ROLES = ["owner", "admin", "buyer"] as const;

export async function PATCH(request: Request, { params }: Ctx) {
  const { id } = await params;
  if (!isUuid(id)) return accountFail("notFound", 404);
  const g = await guardCompanyWrite(request, { bucket: "address-write", roles: [...ROLES] });
  if (g.res) return g.res;
  const { ctx } = g;
  const company = ctx.membership.company;

  const parsed = parseAddressInput(company.countryCode, ctx.body);
  if (!parsed.ok) return accountFail("validation", 400, { fields: parsed.fields });
  const { data, error } = await ctx.supabase
    .from("customer_addresses").update(parsed.value).eq("id", id).eq("company_id", company.id).select("*").maybeSingle();
  if (error) return dbFail(error);
  if (!data) return accountFail("notFound", 404);
  void auditAccount({ userId: ctx.user.id, companyId: company.id, action: "address.update", targetType: "address", targetId: id, ipKey: ctx.ipKey });
  const completeness = await refreshCompleteness(ctx.supabase, ctx.profile, ctx.user.id, company.id);
  return accountJson({ ok: true, address: mapAddressRow(data), completeness });
}

export async function DELETE(request: Request, { params }: Ctx) {
  const { id } = await params;
  if (!isUuid(id)) return accountFail("notFound", 404);
  const g = await guardCompanyWrite(request, { bucket: "address-write", roles: [...ROLES], withBody: false });
  if (g.res) return g.res;
  const { ctx } = g;
  const company = ctx.membership.company;
  const { data, error } = await ctx.supabase
    .from("customer_addresses").delete().eq("id", id).eq("company_id", company.id).select("id").maybeSingle();
  if (error) return dbFail(error);
  if (!data) return accountFail("notFound", 404);
  void auditAccount({ userId: ctx.user.id, companyId: company.id, action: "address.delete", targetType: "address", targetId: id, ipKey: ctx.ipKey });
  const completeness = await refreshCompleteness(ctx.supabase, ctx.profile, ctx.user.id, company.id);
  return accountJson({ ok: true, completeness });
}
