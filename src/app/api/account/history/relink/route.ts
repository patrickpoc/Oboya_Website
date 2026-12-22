import { authRateLimited } from "@/lib/security/auth-rate-limit.server";
import { accountFail, accountJson } from "@/lib/account/api.server";
import { requireCustomerApi } from "@/lib/account/dal.server";
import { relinkHistory } from "@/lib/account/history.server";
import { isSameOrigin } from "@/lib/security/public-request";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

/** POST /api/account/history/relink — re-run the e-mail match (5/day per user). */
export async function POST(request: Request) {
  if (!isSupabaseConfigured()) return accountFail("unavailable", 503);
  if (!isSameOrigin(request)) return accountFail("forbidden", 403);
  const auth = await requireCustomerApi();
  if (!auth.ok) return accountFail(auth.error, auth.status);
  if (await authRateLimited("history-relink", auth.user.id, 5, 24 * 60 * 60 * 1000)) return accountFail("rateLimited", 429);
  return accountJson({ ok: true, linked: await relinkHistory(auth.user.id) });
}
