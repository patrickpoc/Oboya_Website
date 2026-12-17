import { redactPayment } from "@/lib/cms/orders/redact";
import { parseTransition } from "@/lib/cms/orders/validation";
import { transitionOrder } from "@/lib/cms/server/orders.server";
import { badRequest, customerRoute, json, readJson } from "@/lib/cms/server/customers-route.server";

export const dynamic = "force-dynamic";

/** Staff status action; the RPC enforces the lifecycle matrix and syncs the inbox lead. */
export const POST = customerRoute("edit", async ({ params, request, user }) => {
  const parsed = parseTransition(await readJson(request));
  if (!parsed.ok) return badRequest(parsed.error);
  return json({ ok: true, order: redactPayment(await transitionOrder(params.id, parsed.value, user), user) });
});
