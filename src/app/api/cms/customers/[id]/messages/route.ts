import { isUuid, parseMessageBody } from "@/lib/cms/customers/validation";
import { listMessages, markMessagesRead, replyMessage } from "@/lib/cms/server/customers.server";
import { badRequest, customerRoute, json, readJson } from "@/lib/cms/server/customers-route.server";

export const dynamic = "force-dynamic";

export const GET = customerRoute("view", async ({ params }) => json({ ok: true, messages: await listMessages(params.id) }));

/** Staff reply on one of the company's order threads (signed with the staff name). */
export const POST = customerRoute("edit", async ({ params, request, user }) => {
  const parsed = parseMessageBody(await readJson(request));
  if (!parsed.ok) return badRequest(parsed.error);
  const message = await replyMessage(params.id, parsed.value.orderId, parsed.value.body, user);
  return json({ ok: true, message }, { status: 201 });
});

/** Mark a thread as read by staff. */
export const PATCH = customerRoute("edit", async ({ params, request }) => {
  const body = (await readJson(request)) as { orderId?: unknown } | null;
  if (!body || !isUuid(body.orderId)) return badRequest("orderId is required");
  await markMessagesRead(params.id, body.orderId);
  return json({ ok: true });
});
