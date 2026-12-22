import { authRateLimited } from "@/lib/security/auth-rate-limit.server";
import { accountFail, accountJson } from "@/lib/account/api.server";
import { dbFail, guardCompanyWrite, issueInvite } from "@/lib/account/company-api.server";
import { auditAccount } from "@/lib/account/company.server";
import { canAssignRole, isMemberRole } from "@/lib/account/company.shared";
import { isUuid } from "@/lib/account/orders.shared";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

async function readInvite(ctx: Awaited<ReturnType<typeof guardCompanyWrite>>["ctx"] & object, id: string) {
  const { data } = await ctx.supabase
    .from("company_invites").select("id,email,role").eq("id", id).eq("company_id", ctx.membership.company.id).is("accepted_at", null).maybeSingle();
  return data && isMemberRole(data.role) ? { email: data.email as string, role: data.role } : null;
}

/** Resend: replaces the pending invite with a fresh token/expiry and queues a new e-mail. */
export async function POST(request: Request, { params }: Ctx) {
  const { id } = await params;
  if (!isUuid(id)) return accountFail("notFound", 404);
  const g = await guardCompanyWrite(request, { bucket: "invite-ip", roles: ["owner", "admin"], withBody: false, max: 30 });
  if (g.res) return g.res;
  const { ctx } = g;
  const invite = await readInvite(ctx, id);
  if (!invite) return accountFail("notFound", 404);
  if (!canAssignRole(ctx.membership.role, invite.role)) return accountFail("forbidden", 403);
  if (
    await authRateLimited("invite-user", ctx.user.id, 10, 60 * 60_000) ||
    await authRateLimited("invite-company", ctx.membership.company.id, 30, 24 * 60 * 60_000)
  ) return accountFail("rateLimited", 429);
  return issueInvite(ctx, invite.email, invite.role, "invite.resend");
}

export async function DELETE(request: Request, { params }: Ctx) {
  const { id } = await params;
  if (!isUuid(id)) return accountFail("notFound", 404);
  const g = await guardCompanyWrite(request, { bucket: "invite-revoke", roles: ["owner", "admin"], withBody: false });
  if (g.res) return g.res;
  const { ctx } = g;
  const invite = await readInvite(ctx, id);
  if (!invite) return accountFail("notFound", 404);
  if (!canAssignRole(ctx.membership.role, invite.role)) return accountFail("forbidden", 403);
  const { error } = await ctx.supabase.from("company_invites").delete().eq("id", id).eq("company_id", ctx.membership.company.id);
  if (error) return dbFail(error);
  void auditAccount({ userId: ctx.user.id, companyId: ctx.membership.company.id, action: "invite.revoke", targetType: "invite", targetId: id, ipKey: ctx.ipKey });
  return accountJson({ ok: true });
}
