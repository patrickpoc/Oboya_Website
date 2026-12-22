import { authRateLimited } from "@/lib/security/auth-rate-limit.server";
import { accountFail, accountJson } from "@/lib/account/api.server";
import { requireCustomerApi } from "@/lib/account/dal.server";
import { buildReorder, loadOrderDetail } from "@/lib/account/orders.server";
import { isSameOrigin } from "@/lib/security/public-request";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** POST /api/account/orders/[id]/reorder — items re-validated against the live catalogue (no prices). */
export async function POST(request: Request, { params }: Ctx) {
  if (!isSupabaseConfigured()) return accountFail("unavailable", 503);
  if (!isSameOrigin(request)) return accountFail("forbidden", 403);
  const auth = await requireCustomerApi();
  if (!auth.ok) return accountFail(auth.error, auth.status);
  if (await authRateLimited("order-reorder", auth.user.id, 30, 60 * 60 * 1000)) return accountFail("rateLimited", 429);
  const { id } = await params;
  const order = await loadOrderDetail(id, auth.user.id);
  if (!order) return accountFail("notFound", 404);
  try {
    const result = await buildReorder(order.items, order.countryCode);
    return accountJson(result);
  } catch {
    return accountFail("generic", 500);
  }
}
