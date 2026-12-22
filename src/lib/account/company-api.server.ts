import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { authRateLimited } from "@/lib/security/auth-rate-limit.server";
import { accountClientKey, accountFail, accountJson, readAccountBody } from "@/lib/account/api.server";
import { auditAccount, hashInviteToken, loadMembership, newInviteToken, type Membership } from "@/lib/account/company.server";
import { isUuid } from "@/lib/account/orders.shared";
import { requireCustomerApi } from "@/lib/account/dal.server";
import type { CompanyMemberRole, CustomerProfile } from "@/lib/account/types";
import { enqueueEmail } from "@/lib/email/enqueue.server";
import { isSameOrigin } from "@/lib/security/public-request";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import type { User } from "@supabase/supabase-js";

export type CompanyCtx = {
  user: User;
  profile: CustomerProfile;
  supabase: SupabaseClient;
  membership: Membership;
  body: Record<string, unknown>;
  ipKey: string;
};

/**
 * Shared guard for company/address/team mutations: origin -> bounded JSON -> session customer -> rate limit ->
 * membership with one of `roles` (RLS stays the second line of defence).
 */
export async function guardCompanyWrite(
  request: Request,
  opts: { bucket: string; roles: CompanyMemberRole[]; withBody?: boolean; max?: number; windowMs?: number; maxBytes?: number }
): Promise<{ res: Response; ctx?: undefined } | { res?: undefined; ctx: CompanyCtx }> {
  if (!isSupabaseConfigured()) return { res: accountFail("unavailable", 503) };
  let body: Record<string, unknown> = {};
  if (opts.withBody !== false) {
    const read = await readAccountBody(request, opts.maxBytes ?? 8192);
    if (read.res) return { res: read.res };
    if (!read.body || typeof read.body !== "object" || Array.isArray(read.body)) return { res: accountFail("invalidBody", 400) };
    body = read.body as Record<string, unknown>;
  } else {
    if (!isSameOrigin(request)) return { res: accountFail("forbidden", 403) };
  }
  const auth = await requireCustomerApi();
  if (!auth.ok) return { res: accountFail(auth.error, auth.status) };
  const ipKey = accountClientKey(request);
  if (await authRateLimited(opts.bucket, `${auth.user.id}:${ipKey}`, opts.max ?? 60, opts.windowMs ?? 10 * 60_000)) {
    return { res: accountFail("rateLimited", 429) };
  }
  const supabase = await createClient();
  const companyId = typeof body.companyId === "string" && isUuid(body.companyId) ? body.companyId : undefined;
  const membership = await loadMembership(supabase, auth.user.id, companyId);
  if (!membership) return { res: accountFail("no_company", 404) };
  if (!opts.roles.includes(membership.role)) return { res: accountFail("forbidden", 403) };
  return { ctx: { user: auth.user, profile: auth.profile, supabase, membership, body, ipKey } };
}

/** Maps a Postgres/RPC error to an API response. */
export function dbFail(error: { code?: string; message?: string }): Response {
  const m = error.message ?? "";
  if (m.includes("last_owner")) return accountFail("last_owner", 409);
  if (error.code === "23505") return accountFail("conflict", 409);
  if (error.code === "42501") return accountFail("forbidden", 403);
  if (m.includes("invite_rate_limited")) return accountFail("rateLimited", 429);
  if (m.includes("team_not_available")) return accountFail("team_not_available", 409);
  if (m.includes("invalid_invite") || error.code === "22023" || error.code === "23514") return accountFail("validation", 400);
  return accountFail("unavailable", 503);
}

/** Creates (or replaces) the pending invite via RPC and queues the e-mail. Token is returned only to the outbox. */
export async function issueInvite(ctx: CompanyCtx, email: string, role: CompanyMemberRole, action: "invite.create" | "invite.resend") {
  const token = newInviteToken();
  const { data: inviteId, error } = await ctx.supabase.rpc("customer_invite_member", {
    p_company: ctx.membership.company.id, p_email: email, p_role: role, p_token_hash: hashInviteToken(token),
  });
  // The route already verified a company account, so the RPC refusing the invite means the profile is incomplete.
  if (error?.message?.includes("team_not_available")) return accountFail("company_incomplete", 409);
  if (error) return dbFail(error);
  const mail = await enqueueEmail({
    to: email, template: "invite", locale: ctx.profile.locale, params: { path: `/account/invite/${token}` },
    dedupeKey: `invite:${inviteId}`,
  });
  void auditAccount({
    userId: ctx.user.id, companyId: ctx.membership.company.id, action, targetType: "invite", targetId: String(inviteId),
    meta: { role }, ipKey: ctx.ipKey,
  });
  return accountJson({ ok: true, id: inviteId, emailQueued: mail.ok }, 201);
}
