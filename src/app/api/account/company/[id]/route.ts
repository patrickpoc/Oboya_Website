import { accountFail, accountJson } from "@/lib/account/api.server";
import { guardCompanyWrite, dbFail } from "@/lib/account/company-api.server";
import { auditAccount, refreshCompleteness } from "@/lib/account/company.server";
import { parseCompanyInput } from "@/lib/account/company.shared";
import { getCountryRule } from "@/lib/account/countries";
import { isUuid } from "@/lib/account/orders.shared";
import { createServiceClient, isServiceRoleConfigured } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** Company / individual account data and country-specific tax documents. Owner/admin only (RLS enforces too). */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return accountFail("notFound", 404);
  const g = await guardCompanyWrite(request, { bucket: "company-update", roles: ["owner", "admin"] });
  if (g.res) return g.res;
  const { ctx } = g;
  if (ctx.membership.company.id !== id) return accountFail("forbidden", 403);

  const rule = getCountryRule(ctx.membership.company.countryCode);
  const parsed = parseCompanyInput(rule, ctx.body);
  if (!parsed.ok) return accountFail("validation", 400, { fields: parsed.fields });

  // tax_id / tax_id_type / registration are not client-writable (column grants): after the guard (owner/admin of this
  // company) and the country validation above, the write goes through the service role.
  if (!isServiceRoleConfigured()) return accountFail("unavailable", 503);
  const { data, error } = await createServiceClient().from("customer_companies").update(parsed.value).eq("id", id).select("id").maybeSingle();
  if (error) {
    if (error.code === "23505") {
      // Generic validation error (no tax-id existence oracle); the conflict is kept for staff in the audit log.
      void auditAccount({
        userId: ctx.user.id, companyId: id, action: "company.tax_id_conflict", targetType: "company", targetId: id,
        meta: { countryCode: ctx.membership.company.countryCode, taxIdType: parsed.value.tax_id_type }, ipKey: ctx.ipKey,
      });
      return accountFail("validation", 400, { fields: ["document"] });
    }
    return dbFail(error);
  }
  if (!data) return accountFail("forbidden", 403);
  void auditAccount({
    userId: ctx.user.id, companyId: id, action: "company.update", targetType: "company", targetId: id,
    meta: { fields: Object.keys(parsed.value) }, ipKey: ctx.ipKey,
  });
  const completeness = await refreshCompleteness(ctx.supabase, ctx.profile, ctx.user.id, id);
  return accountJson({ ok: true, completeness });
}
