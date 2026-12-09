import { accountFail, accountJson } from "@/lib/account/api.server";
import { dbFail, guardCompanyWrite } from "@/lib/account/company-api.server";
import { auditAccount } from "@/lib/account/company.server";
import { canAssignRole, canModifyMember, isMemberRole } from "@/lib/account/company.shared";
import { isUuid } from "@/lib/account/orders.shared";
import type { CompanyMemberRole } from "@/lib/account/types";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ userId: string }> };

type Guard = Awaited<ReturnType<typeof guardCompanyWrite>>;

/** Shared checks: target is another active member the actor may modify. Last-owner protection is a DB trigger. */
async function loadTarget(ctx: NonNullable<Guard["ctx"]>, userId: string) {
  const { data } = await ctx.supabase
    .from("company_members").select("role").eq("company_id", ctx.membership.company.id).eq("user_id", userId).eq("status", "active").maybeSingle();
  return data && isMemberRole(data.role) ? (data.role as CompanyMemberRole) : null;
}

export async function PATCH(request: Request, { params }: Ctx) {
  const { userId } = await params;
  if (!isUuid(userId)) return accountFail("notFound", 404);
  const g = await guardCompanyWrite(request, { bucket: "member-write", roles: ["owner", "admin"] });
  if (g.res) return g.res;
  const { ctx } = g;
  if (userId === ctx.user.id) return accountFail("forbidden", 403);
  const role = ctx.body.role;
  if (!isMemberRole(role)) return accountFail("validation", 400, { fields: ["role"] });
  const current = await loadTarget(ctx, userId);
  if (!current) return accountFail("notFound", 404);
  if (!canModifyMember(ctx.membership.role, current) || !canAssignRole(ctx.membership.role, role)) return accountFail("forbidden", 403);

  const { data, error } = await ctx.supabase
    .from("company_members").update({ role }).eq("company_id", ctx.membership.company.id).eq("user_id", userId).eq("status", "active").select("user_id").maybeSingle();
  if (error) return dbFail(error);
  if (!data) return accountFail("forbidden", 403);
  void auditAccount({ userId: ctx.user.id, companyId: ctx.membership.company.id, action: "member.role", targetType: "member", targetId: userId, meta: { from: current, to: role }, ipKey: ctx.ipKey });
  return accountJson({ ok: true });
}

export async function DELETE(request: Request, { params }: Ctx) {
  const { userId } = await params;
  if (!isUuid(userId)) return accountFail("notFound", 404);
  const g = await guardCompanyWrite(request, { bucket: "member-write", roles: ["owner", "admin"], withBody: false });
  if (g.res) return g.res;
  const { ctx } = g;
  if (userId === ctx.user.id) return accountFail("forbidden", 403);
  const current = await loadTarget(ctx, userId);
  if (!current) return accountFail("notFound", 404);
  if (!canModifyMember(ctx.membership.role, current)) return accountFail("forbidden", 403);

  const { data, error } = await ctx.supabase
    .from("company_members").update({ status: "removed" }).eq("company_id", ctx.membership.company.id).eq("user_id", userId).eq("status", "active").select("user_id").maybeSingle();
  if (error) return dbFail(error);
  if (!data) return accountFail("forbidden", 403);
  void auditAccount({ userId: ctx.user.id, companyId: ctx.membership.company.id, action: "member.remove", targetType: "member", targetId: userId, meta: { role: current }, ipKey: ctx.ipKey });
  return accountJson({ ok: true });
}
