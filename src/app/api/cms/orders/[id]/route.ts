import { redactPayment } from "@/lib/cms/orders/redact";
import { parseAssigneePatch } from "@/lib/cms/orders/validation";
import { assignOrder, getAdminOrder } from "@/lib/cms/server/orders.server";
import { badRequest, customerRoute, json, readJson } from "@/lib/cms/server/customers-route.server";

export const dynamic = "force-dynamic";

export const GET = customerRoute("view", async ({ params, user }) => json({ ok: true, order: redactPayment(await getAdminOrder(params.id), user) }));

/** Assign the order to a staff member (or clear it). */
export const PATCH = customerRoute("edit", async ({ params, request, user }) => {
  const parsed = parseAssigneePatch(await readJson(request));
  if (!parsed.ok) return badRequest(parsed.error);
  await assignOrder(params.id, parsed.value.assigneeId, user);
  return json({ ok: true, order: redactPayment(await getAdminOrder(params.id), user) });
});
