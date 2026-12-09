import { parseInviteInput } from "@/lib/cms/customers/validation";
import { createInvite, listMembers } from "@/lib/cms/server/customers.server";
import { badRequest, customerRoute, json, readJson } from "@/lib/cms/server/customers-route.server";
import { checkInMemoryRateLimit } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

/** Staff invite for a company account: 20/hour per staff user; token hashed, e-mail via outbox, audited. */
export const POST = customerRoute("edit", async ({ params, request, user }) => {
  const limited = checkInMemoryRateLimit(`customers-invite:${user.id}`, { max: 20, windowMs: 60 * 60_000 });
  if (!limited.ok) return json({ error: "Too many invites" }, { status: 429, headers: { "Retry-After": String(limited.retryAfterSeconds) } });
  const parsed = parseInviteInput(await readJson(request));
  if (!parsed.ok) return badRequest(parsed.error);
  const { emailQueued } = await createInvite(params.id, parsed.value, user);
  return json({ ok: true, emailQueued, ...(await listMembers(params.id)) }, { status: 201 });
});
