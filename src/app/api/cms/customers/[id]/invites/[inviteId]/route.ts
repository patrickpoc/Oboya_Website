import { listMembers, resendInvite, revokeInvite } from "@/lib/cms/server/customers.server";
import { customerRoute, json } from "@/lib/cms/server/customers-route.server";
import { checkInMemoryRateLimit } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

export const DELETE = customerRoute("edit", async ({ params, user }) => {
  await revokeInvite(params.id, params.inviteId, user);
  return json({ ok: true });
});

/** Resend: new token and expiry, new e-mail. Shares the invite rate limit. */
export const PATCH = customerRoute("edit", async ({ params, user }) => {
  const limited = checkInMemoryRateLimit(`customers-invite:${user.id}`, { max: 20, windowMs: 60 * 60_000 });
  if (!limited.ok) return json({ error: "Too many invites" }, { status: 429, headers: { "Retry-After": String(limited.retryAfterSeconds) } });
  const { emailQueued } = await resendInvite(params.id, params.inviteId, user);
  return json({ ok: true, emailQueued, ...(await listMembers(params.id)) });
});
