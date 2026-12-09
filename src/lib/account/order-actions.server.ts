import "server-only";

import type { User } from "@supabase/supabase-js";
import { isUuid } from "@/lib/account/orders.server";
import type { CustomerActionKind, CustomerProfile, OrderStatus } from "@/lib/account/types";
import { enqueueEmail } from "@/lib/email/enqueue.server";
import { notifyStaffCustomerAction } from "@/lib/email/staff-notify.server";
import { scheduleOrderStatusSync } from "@/lib/crm/order-status.server";
import { hashClientIp } from "@/lib/security/client-ip";
import { createClient } from "@/lib/supabase/server";

export type ActionFailure = { ok: false; status: 400 | 403 | 404 | 409 | 500; error: string };

/** Resolves an order the caller can see (RLS) by id or reference → minimal row. */
export async function findVisibleOrder(idOrReference: string) {
  const db = await createClient();
  const base = db.from("customer_orders").select("id,reference,status,company_id,quote_valid_until,created_by");
  const { data } = await (isUuid(idOrReference) ? base.eq("id", idOrReference) : base.eq("reference", idOrReference)).maybeSingle();
  return (data as { id: string; reference: string; status: OrderStatus; company_id: string; quote_valid_until: string | null } | null) ?? null;
}

function mapRpcError(message: string): ActionFailure {
  if (/order_not_found/.test(message)) return { ok: false, status: 404, error: "notFound" };
  if (/forbidden|42501/.test(message)) return { ok: false, status: 403, error: "forbidden" };
  if (/quote_expired/.test(message)) return { ok: false, status: 409, error: "quoteExpired" };
  if (/consent_required/.test(message)) return { ok: false, status: 400, error: "consentRequired" };
  if (/invalid_transition/.test(message)) return { ok: false, status: 409, error: "invalidTransition" };
  return { ok: false, status: 500, error: "generic" };
}

/**
 * Customer transition through the SECURITY DEFINER RPC (the RPC re-checks role >= buyer and the
 * matrix). Notifications are queued, never sent inline.
 */
export async function performCustomerTransition(input: {
  idOrReference: string;
  action: CustomerActionKind;
  message?: string | null;
  consent?: boolean;
  ip: string;
  user: User;
  profile: CustomerProfile;
}): Promise<{ ok: true; status: OrderStatus; reference: string; id: string } | ActionFailure> {
  const order = await findVisibleOrder(input.idOrReference);
  if (!order) return { ok: false, status: 404, error: "notFound" };
  const db = await createClient();
  const payload: Record<string, string> = {};
  if (input.message) payload.message = input.message;
  if (input.action === "accept") {
    payload.consent = input.consent ? "true" : "false";
    payload.ip_hash = hashClientIp(input.ip);
  }
  const { data, error } = await db.rpc("customer_order_transition", { p_order_id: order.id, p_action: input.action, p_payload: payload });
  if (error) return mapRpcError(error.message ?? "");
  const row = (data ?? {}) as { status?: OrderStatus; updated_at?: string };
  const status = row.status ?? order.status;

  const stamp = (row.updated_at ?? new Date().toISOString()).slice(0, 16);
  if (input.action === "accept" && input.user.email) {
    await enqueueEmail({
      to: input.user.email, template: "accepted", locale: input.profile.locale, toUserId: input.user.id,
      params: { reference: order.reference, path: `/account/orders/${order.id}` }, dedupeKey: `accepted:${order.id}:${stamp}`,
    });
  }
  await notifyStaffCustomerAction({ id: order.id, reference: order.reference }, input.action, stamp);
  scheduleOrderStatusSync(order.id);
  return { ok: true, status, reference: order.reference, id: order.id };
}

/** Marks all staff messages of an order as read by the customer. */
export async function markOrderMessagesRead(idOrReference: string): Promise<{ ok: true; updated: number } | ActionFailure> {
  const order = await findVisibleOrder(idOrReference);
  if (!order) return { ok: false, status: 404, error: "notFound" };
  const db = await createClient();
  const { data, error } = await db.from("customer_order_messages")
    .update({ read_by_customer_at: new Date().toISOString() })
    .eq("order_id", order.id).eq("author_type", "staff").is("read_by_customer_at", null).select("id");
  if (error) return mapRpcError(error.message ?? "");
  return { ok: true, updated: data?.length ?? 0 };
}
