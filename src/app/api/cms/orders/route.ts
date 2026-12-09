import { parseOrderListQuery } from "@/lib/cms/orders/validation";
import { listAdminOrders } from "@/lib/cms/server/orders.server";
import { customerRoute, json } from "@/lib/cms/server/customers-route.server";

export const dynamic = "force-dynamic";

/** Paginated, filtered order list (no contact data, no prices). */
export const GET = customerRoute("view", async ({ request, user }) => {
  const query = parseOrderListQuery(new URL(request.url).searchParams);
  const result = await listAdminOrders(query, user);
  return json({ ok: true, ...result, page: query.page, limit: query.limit });
});
