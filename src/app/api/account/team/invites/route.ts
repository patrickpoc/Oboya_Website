import { authRateLimited } from "@/lib/security/auth-rate-limit.server";
import { accountFail } from "@/lib/account/api.server";
import { guardCompanyWrite, issueInvite } from "@/lib/account/company-api.server";
import { canAssignRole, inviteSchema } from "@/lib/account/company.shared";

export const dynamic = "force-dynamic";

/** Invite by e-mail (owner/admin). 10/hour per user, 30/day per company. Hashed token, 7-day expiry, e-mail via outbox. */
export async function POST(request: Request) {
  const g = await guardCompanyWrite(request, { bucket: "invite-ip", roles: ["owner", "admin"], max: 30 });
  if (g.res) return g.res;
  const { ctx } = g;
  const company = ctx.membership.company;
  if (company.accountType !== "company") return accountFail("team_not_available", 409);

  const parsed = inviteSchema.safeParse(ctx.body);
  if (!parsed.success) return accountFail("validation", 400, { fields: ["email"] });
  if (!canAssignRole(ctx.membership.role, parsed.data.role)) return accountFail("forbidden", 403);
  if (
    await authRateLimited("invite-user", ctx.user.id, 10, 60 * 60_000) ||
    await authRateLimited("invite-company", company.id, 30, 24 * 60 * 60_000)
  ) return accountFail("rateLimited", 429);

  return issueInvite(ctx, parsed.data.email, parsed.data.role, "invite.create");
}
