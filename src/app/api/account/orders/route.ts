import { accountFail, accountJson } from "@/lib/account/api.server";
import { requireCustomerApi } from "@/lib/account/dal.server";
import { isOrderListFilter, listOrders } from "@/lib/account/orders.server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

/** GET /api/account/orders?filter=all|open|action|closed&q=<reference or SKU> — RLS-scoped list. */
export async function GET(request: Request) {
  if (!isSupabaseConfigured()) return accountFail("unavailable", 503);
  const auth = await requireCustomerApi();
  if (!auth.ok) return accountFail(auth.error, auth.status);
  const url = new URL(request.url);
  const filter = url.searchParams.get("filter");
  try {
    const orders = await listOrders({ filter: isOrderListFilter(filter) ? filter : "all", q: url.searchParams.get("q") ?? undefined });
    return accountJson({ orders });
  } catch {
    return accountFail("generic", 500);
  }
}
