import { resendOutbox } from "@/lib/cms/orders/payments.server";
import { getAdminOrder } from "@/lib/cms/server/orders.server";
import { json, paymentsRoute } from "@/lib/cms/payments/route.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Re-queues one CRM delivery (`payments` edit). */
export const POST = paymentsRoute("edit", async ({ params, user }) => {
  await resendOutbox(params.id, params.outboxId, user);
  return json({ ok: true, order: await getAdminOrder(params.id) });
});
