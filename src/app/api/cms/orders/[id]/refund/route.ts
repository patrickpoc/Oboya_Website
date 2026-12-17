import { parseRefundBody } from "@/lib/cms/orders/refund";
import { refundPayment } from "@/lib/cms/orders/payments.server";
import { getAdminOrder } from "@/lib/cms/server/orders.server";
import { json, paymentsRoute } from "@/lib/cms/payments/route.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Full or partial refund through the gateway. Requires `payments` edit; same-origin enforced by paymentsRoute. */
export const POST = paymentsRoute("edit", async ({ params, request, user }) => {
  const parsed = parseRefundBody(await request.json().catch(() => null));
  if (!parsed.ok) return json({ error: parsed.error }, { status: 400 });
  const { amount } = await refundPayment(params.id, parsed.value, user);
  return json({ ok: true, amount, order: await getAdminOrder(params.id) });
});
