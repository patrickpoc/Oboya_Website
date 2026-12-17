import { isUuid } from "@/lib/cms/customers/validation";
import { resyncPayment } from "@/lib/cms/orders/payments.server";
import { getAdminOrder } from "@/lib/cms/server/orders.server";
import { json, paymentsRoute } from "@/lib/cms/payments/route.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Manual re-fetch of one attempt from the gateway (`payments` edit). */
export const POST = paymentsRoute("edit", async ({ params, request, user }) => {
  const body = (await request.json().catch(() => null)) as { attemptId?: unknown } | null;
  if (!body || typeof body.attemptId !== "string" || !isUuid(body.attemptId)) return json({ error: "Invalid attempt" }, { status: 400 });
  const { applied } = await resyncPayment(params.id, body.attemptId, user);
  return json({ ok: true, applied, order: await getAdminOrder(params.id) });
});
