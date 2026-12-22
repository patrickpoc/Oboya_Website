import { authRateLimited } from "@/lib/security/auth-rate-limit.server";
import { accountFail, accountJson } from "@/lib/account/api.server";
import { requireCustomerApi } from "@/lib/account/dal.server";
import { loadHistoryDetail } from "@/lib/account/history.server";
import { buildReorder, isUuid } from "@/lib/account/orders.server";
import { isSameOrigin } from "@/lib/security/public-request";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ submissionId: string }> };

/** POST /api/account/history/[submissionId]/reorder — legacy items re-validated against the catalogue. */
export async function POST(request: Request, { params }: Ctx) {
  if (!isSupabaseConfigured()) return accountFail("unavailable", 503);
  if (!isSameOrigin(request)) return accountFail("forbidden", 403);
  const auth = await requireCustomerApi();
  if (!auth.ok) return accountFail(auth.error, auth.status);
  if (await authRateLimited("order-reorder", auth.user.id, 30, 60 * 60 * 1000)) return accountFail("rateLimited", 429);
  const { submissionId } = await params;
  if (!isUuid(submissionId)) return accountFail("notFound", 404);
  const entry = await loadHistoryDetail(submissionId);
  if (!entry) return accountFail("notFound", 404);
  try {
    return accountJson(await buildReorder(entry.items, null));
  } catch {
    return accountFail("generic", 500);
  }
}
