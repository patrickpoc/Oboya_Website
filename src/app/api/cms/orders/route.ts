import { parseOrderListQuery } from "@/lib/cms/orders/validation";
import { listAdminOrders, listPaymentAccountOptions } from "@/lib/cms/server/orders.server";
import { canViewPayments, redactPayment } from "@/lib/cms/orders/redact";
import { customerRoute, json } from "@/lib/cms/server/customers-route.server";

export const dynamic = "force-dynamic";

/** Paginated, filtered order list (no contact data, no prices). */
export const GET = customerRoute("view", async ({ request, user }) => {
  const query = parseOrderListQuery(new URL(request.url).searchParams);
  const allowed = canViewPayments(user);
  const [result, accounts] = await Promise.all([listAdminOrders(query, user), allowed ? listPaymentAccountOptions() : Promise.resolve([])]);
  return json({ ok: true, ...result, items: result.items.map((row) => redactPayment(row, user)), accounts, page: query.page, limit: query.limit });
});
