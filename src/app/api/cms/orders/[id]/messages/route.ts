import { parseMessageBody } from "@/lib/cms/customers/validation";
import { markOrderRead, replyToOrder } from "@/lib/cms/server/orders.server";
import { badRequest, customerRoute, json, readJson } from "@/lib/cms/server/customers-route.server";

export const dynamic = "force-dynamic";

/** Staff reply, signed with the staff display name (never the e-mail). */
export const POST = customerRoute("edit", async ({ params, request, user }) => {
  const raw = (await readJson(request)) as { body?: unknown } | null;
  const parsed = parseMessageBody({ orderId: params.id, body: raw?.body });
  if (!parsed.ok) return badRequest(parsed.error);
  return json({ ok: true, message: await replyToOrder(params.id, parsed.value.body, user) }, { status: 201 });
});

/** Mark the customer's messages as read by staff. */
export const PATCH = customerRoute("edit", async ({ params }) => {
  await markOrderRead(params.id);
  return json({ ok: true });
});
