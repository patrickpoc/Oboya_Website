import { accountFail, accountJson } from "@/lib/account/api.server";
import { requireCustomerApi } from "@/lib/account/dal.server";
import { loadOrderDetail } from "@/lib/account/orders.server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/account/orders/[id|reference] — detail under RLS; 404 when not a member. */
export async function GET(_request: Request, { params }: Ctx) {
  if (!isSupabaseConfigured()) return accountFail("unavailable", 503);
  const auth = await requireCustomerApi();
  if (!auth.ok) return accountFail(auth.error, auth.status);
  const { id } = await params;
  if (!id || id.length > 40) return accountFail("notFound", 404);
  const order = await loadOrderDetail(id, auth.user.id);
  if (!order) return accountFail("notFound", 404);
  return accountJson({ order });
}
