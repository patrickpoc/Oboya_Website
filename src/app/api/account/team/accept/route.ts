import { authRateLimited } from "@/lib/security/auth-rate-limit.server";
import { z } from "zod";
import { accountClientKey, accountFail, accountJson, readAccountBody } from "@/lib/account/api.server";
import { auditAccount, hashInviteToken, inspectInvite, isInviteToken } from "@/lib/account/company.server";
import { requireCustomerApi } from "@/lib/account/dal.server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const schema = z.object({ token: z.string().refine(isInviteToken) });

/** Accepts an invite. The caller must be signed in with the invited, verified e-mail (also enforced by the RPC). */
export async function POST(request: Request) {
  if (!isSupabaseConfigured()) return accountFail("unavailable", 503);
  const read = await readAccountBody(request, 512);
  if (read.res) return read.res;
  const auth = await requireCustomerApi();
  if (!auth.ok) return accountFail(auth.error, auth.status);
  const ipKey = accountClientKey(request);
  if (await authRateLimited("invite-accept", `${auth.user.id}:${ipKey}`, 10, 10 * 60_000)) return accountFail("rateLimited", 429);
  const parsed = schema.safeParse(read.body);
  if (!parsed.success) return accountFail("invite_invalid", 400);

  const state = await inspectInvite(parsed.data.token, auth.user.email);
  if (state.state !== "ok") return accountFail(`invite_${state.state}`, state.state === "invalid" ? 404 : 409);

  const supabase = await createClient();
  const { data: companyId, error } = await supabase.rpc("customer_accept_invite", { p_token_hash: hashInviteToken(parsed.data.token) });
  if (error) return accountFail(error.message.includes("invite_invalid") ? "invite_invalid" : "unavailable", error.message.includes("invite_invalid") ? 409 : 503);
  void auditAccount({ userId: auth.user.id, companyId: String(companyId), action: "invite.accept", targetType: "company", targetId: String(companyId), meta: { role: state.role }, ipKey });
  return accountJson({ ok: true });
}
