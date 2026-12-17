import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { isUuid } from "@/lib/cms/customers/validation";
import { GatewayError } from "@/lib/cms/payments/gateways.server";
import { addAuditLogDurable } from "@/lib/cms/server/audit-logs.server";
import type { AdminAllocation, AdminOutboxDelivery, AdminPaymentAttempt, AdminPaymentInfo, AdminPaymentRefund } from "@/lib/cms/orders/types";
import type { OrderSnapshotInput } from "@/lib/crm/order-events.server";
import type { CmsUser } from "@/lib/cms/types";
import { createServiceClient } from "@/lib/supabase/admin";
import { getAccountCredentials, mapAccountRow } from "@/lib/shop/payments/accounts.server";
import { applyPaymentEvent } from "@/lib/shop/payments/apply-event.server";
import { findMpPaymentByReference, getMpPayment } from "@/lib/shop/payments/mercadopago.server";
import { checkPaymentMatchesAttempt, toApplyEventPayload } from "@/lib/shop/payments/mercadopago-map";
import { buildExportOrder, pickAttempt, type ExportOrder } from "./export";
import { REFUNDABLE_STATUSES, type RefundInput } from "./refund";

const db = (): SupabaseClient => createServiceClient();
type Row = Record<string, unknown>;
type Actor = Pick<CmsUser, "id" | "name">;

const str = (v: unknown) => (typeof v === "string" && v ? v : null);
const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);
const REFUNDED_FAMILY = ["approved", "partially_refunded", "refunded", "charged_back", "in_mediation"];

function mapAttempt(a: Row, account: Row | undefined): AdminPaymentAttempt {
  const raw = (a.raw && typeof a.raw === "object" ? a.raw : {}) as Row;
  const alloc = (a.allocation && typeof a.allocation === "object" ? a.allocation : {}) as Row;
  const amount = num(a.amount) ?? 0;
  const refunded = num(a.refunded_amount) ?? 0;
  const refundable = (REFUNDABLE_STATUSES as readonly string[]).includes(String(a.status)) ? Math.max(0, Math.round((amount - refunded) * 100) / 100) : 0;
  return {
    id: String(a.id), attemptNo: num(a.attempt_no) ?? 1, status: String(a.status), gateway: String(a.gateway), environment: String(a.environment),
    accountSlug: str(account?.slug), legalEntityName: str(account?.legal_entity_name), taxId: str(account?.tax_id),
    preferenceId: str(a.provider_preference_id), sessionId: str(a.provider_session_id), paymentId: str(a.provider_payment_id),
    providerStatus: str(a.provider_status), providerStatusDetail: str(a.provider_status_detail),
    paymentMethod: str(a.payment_method_id), paymentType: str(a.payment_type), installments: num(a.installments),
    amount, currency: String(a.currency), feeAmount: num(a.fee_amount), netAmount: num(a.net_amount), refundedAmount: refunded, refundable,
    mixedCart: a.mixed_cart === true,
    allocations: (Array.isArray(alloc.entities) ? (alloc.entities as Row[]) : []).map((e): AdminAllocation => ({
      accountSlug: String(e.accountSlug ?? ""), legalEntityName: String(e.legalEntityName ?? ""),
      amount: num(e.amount) ?? 0, percent: num(e.percent) ?? 0, skus: Array.isArray(e.skus) ? (e.skus as string[]) : [],
    })),
    stockState: String(a.stock_state ?? "none"),
    moneyReleaseDate: str(raw.money_release_date),
    redirectUrl: ["created", "redirected", "pending"].includes(String(a.status)) ? str(a.redirect_url) : null,
    createdAt: String(a.created_at), approvedAt: str(a.approved_at), expiresAt: str(a.expires_at),
  };
}

async function accountsById(ids: string[]): Promise<Map<string, Row>> {
  const map = new Map<string, Row>();
  if (ids.length === 0) return map;
  const { data, error } = await db().from("payment_gateway_accounts").select("*").in("id", ids);
  if (error) throw new Error(error.message);
  for (const r of (data ?? []) as Row[]) map.set(String(r.id), r);
  return map;
}

/** Attempts + refunds + outbox for one order; null when it never had a payment attempt. */
export async function getOrderPayment(orderId: string): Promise<AdminPaymentInfo | null> {
  const { data, error } = await db().from("payment_attempts").select("*").eq("order_id", orderId).order("attempt_no", { ascending: false });
  if (error) throw new Error(error.message);
  const attempts = (data ?? []) as Row[];
  if (attempts.length === 0) return null;
  const ids = attempts.map((a) => String(a.id));
  const [accounts, refunds, outbox] = await Promise.all([
    accountsById([...new Set(attempts.map((a) => String(a.account_id)))]),
    db().from("payment_refunds").select("id, attempt_id, provider_refund_id, amount, status, reason, actor_label, created_at").in("attempt_id", ids).order("created_at", { ascending: false }),
    db().from("integration_outbox").select("id, target, event, status, attempts, last_error, sent_at, created_at").eq("aggregate_id", orderId).order("created_at", { ascending: false }).limit(30),
  ]);
  if (refunds.error) throw new Error(refunds.error.message);
  if (outbox.error) throw new Error(outbox.error.message);
  return {
    attempts: attempts.map((a) => mapAttempt(a, accounts.get(String(a.account_id)))),
    refunds: ((refunds.data ?? []) as Row[]).map((r): AdminPaymentRefund => ({
      id: String(r.id), attemptId: String(r.attempt_id), providerRefundId: str(r.provider_refund_id), amount: num(r.amount) ?? 0,
      status: String(r.status), reason: str(r.reason), actorLabel: str(r.actor_label), createdAt: String(r.created_at),
    })),
    outbox: ((outbox.data ?? []) as Row[]).map((o): AdminOutboxDelivery => ({
      id: String(o.id), target: String(o.target), event: String(o.event), status: String(o.status), attempts: num(o.attempts) ?? 0,
      lastError: str(o.last_error), sentAt: str(o.sent_at), createdAt: String(o.created_at),
    })),
    duplicatePayment: attempts.filter((a) => a.provider_payment_id && REFUNDED_FAMILY.includes(String(a.status))).length > 1,
  };
}

/** Audit trail: staff-visible order event + cms_audit_logs under the `payments` module. */
async function audit(actor: Actor, order: Row, action: string, meta: Record<string, unknown>, details: string) {
  const { error } = await db().from("customer_order_events").insert({
    order_id: order.id, kind: action, actor_type: "staff", actor_id: actor.id, actor_label: actor.name, meta,
  });
  if (error) console.error("customer_order_events insert failed:", error.message);
  try {
    await addAuditLogDurable({
      userId: actor.id, userName: actor.name, action: `orders.${action}`, module: "payments", resourceId: String(order.id),
      entityType: "order", entityLabel: String(order.reference), details,
    });
  } catch (err) {
    console.error("cms_audit_logs insert failed:", err instanceof Error ? err.message : "unknown");
  }
}

async function loadAttempt(orderId: string, attemptId: string): Promise<{ order: Row; attempt: Row; account: Row }> {
  const { data: order } = await db().from("customer_orders").select("id, reference").eq("id", orderId).maybeSingle();
  if (!order) throw new GatewayError(404, "Not found");
  const { data: attempt } = await db().from("payment_attempts").select("*").eq("id", attemptId).eq("order_id", orderId).maybeSingle();
  if (!attempt) throw new GatewayError(404, "Not found");
  const { data: account } = await db().from("payment_gateway_accounts").select("*").eq("id", (attempt as Row).account_id as string).maybeSingle();
  if (!account) throw new GatewayError(404, "Not found");
  return { order: order as Row, attempt: attempt as Row, account: account as Row };
}

/** Re-fetch + apply through the same RPC the webhook uses (stock, cancel on full refund, outbox). */
async function refetchAndApply(attempt: Row, account: Row): Promise<boolean> {
  if (attempt.gateway !== "mercadopago") throw new GatewayError(409, "unsupported_gateway");
  const creds = getAccountCredentials(mapAccountRow(account).secretRef);
  if (!creds) throw new GatewayError(409, "credentials_missing");
  const payment = attempt.provider_payment_id
    ? await getMpPayment(creds.accessToken, String(attempt.provider_payment_id))
    : await findMpPaymentByReference(creds.accessToken, String(attempt.order_id), String(attempt.id));
  if (!payment) return false;
  const mismatch = checkPaymentMatchesAttempt(payment, {
    id: String(attempt.id), order_id: String(attempt.order_id), amount: num(attempt.amount) ?? 0, currency: String(attempt.currency),
  });
  if (mismatch) throw new GatewayError(409, mismatch);
  const payload = toApplyEventPayload(String(attempt.id), payment);
  return payload ? (await applyPaymentEvent(payload)).applied : false;
}

export async function resyncPayment(orderId: string, attemptId: string, actor: Actor): Promise<{ applied: boolean }> {
  const { order, attempt, account } = await loadAttempt(orderId, attemptId);
  let applied: boolean;
  try {
    applied = await refetchAndApply(attempt, account);
  } catch (error) {
    if (error instanceof GatewayError) throw error;
    throw new GatewayError(502, "gateway_unavailable");
  }
  await audit(actor, order, "payment_resync", { attempt_id: attemptId, applied }, `resync attempt ${attempt.attempt_no}`);
  return { applied };
}

async function postMpRefund(accessToken: string, paymentId: string, amount: number | null, key: string): Promise<{ id: string; status: string }> {
  if (!/^\d{1,20}$/.test(paymentId)) throw new GatewayError(409, "no_payment_id");
  let response: Response;
  try {
    response = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}/refunds`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json", Accept: "application/json", "X-Idempotency-Key": key },
      body: amount === null ? undefined : JSON.stringify({ amount }),
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
  } catch {
    throw new GatewayError(502, "gateway_unavailable");
  }
  // Never echo the gateway body (may contain payer data).
  if (!response.ok) throw new GatewayError(response.status >= 500 ? 502 : 422, response.status >= 500 ? "gateway_unavailable" : "gateway_rejected");
  const data = (await response.json().catch(() => ({}))) as { id?: number | string; status?: string };
  return { id: String(data.id ?? ""), status: String(data.status ?? "approved") };
}

const RESERVE_ERRORS: Record<string, number> = {
  attempt_not_found: 404, amount_exceeds_remaining: 422, not_refundable: 409, unsupported_gateway: 409, no_payment_id: 409, request_id_conflict: 409,
};

/** MP refund status -> our row status (only approved / pending count against the remaining balance). */
const settledStatus = (mp: string) => (mp === "approved" ? "approved" : mp === "rejected" || mp === "cancelled" ? "failed" : "pending");

async function settleRefund(refundId: string, fields: { status: string; provider_refund_id?: string | null; raw: Row }) {
  const { error } = await db().from("payment_refunds").update(fields).eq("id", refundId);
  if (error) console.error("payment_refunds update failed:", error.message);
  return !error;
}

export async function refundPayment(orderId: string, input: RefundInput, actor: Actor): Promise<{ amount: number }> {
  const { order, attempt, account } = await loadAttempt(orderId, input.attemptId);
  const creds = getAccountCredentials(mapAccountRow(account).secretRef);
  if (!creds) throw new GatewayError(409, "credentials_missing");
  // Reserve under a row lock: the pending row (id = client request id) both caps the amount and dedupes retries.
  const { data, error: reserveError } = await db().rpc("payment_refund_reserve", {
    p_attempt_id: input.attemptId, p_request_id: input.requestId, p_amount: input.amount, p_reason: input.reason,
    p_actor_id: actor.id, p_actor_label: actor.name,
  });
  if (reserveError) {
    const code = Object.keys(RESERVE_ERRORS).find((c) => reserveError.message.includes(c));
    if (code) throw new GatewayError(RESERVE_ERRORS[code], code);
    throw new Error(`refund reserve: ${reserveError.message}`);
  }
  const reservation = data as { id: string; amount: number; status: string; full: boolean; duplicate: boolean };
  const amount = Number(reservation.amount);
  if (reservation.duplicate && reservation.status === "approved") return { amount };
  if (reservation.duplicate && reservation.status === "failed") throw new GatewayError(409, "gateway_rejected");
  let refund: { id: string; status: string };
  try {
    refund = await postMpRefund(creds.accessToken, String(attempt.provider_payment_id), reservation.full ? null : amount, `refund:${reservation.id}`);
  } catch (error) {
    const code = error instanceof GatewayError ? error.message : "error";
    // A definite rejection frees the reservation; an unknown outcome (timeout / 5xx) stays pending until resync reconciles it.
    if (code === "gateway_rejected") await settleRefund(reservation.id, { status: "failed", raw: { full: reservation.full, error: code } });
    await audit(actor, order, "refund_failed", { attempt_id: input.attemptId, amount, code }, `refund failed ${amount}`);
    throw error;
  }
  const saved = await settleRefund(reservation.id, {
    status: settledStatus(refund.status), provider_refund_id: refund.id || null, raw: { full: reservation.full, id: refund.id, status: refund.status },
  });
  await audit(actor, order, "refund", { attempt_id: input.attemptId, amount, full: reservation.full, reason: input.reason, refund_id: refund.id }, `refund ${amount} ${String(attempt.currency)}`);
  // Order state (full refund cancels the order and returns stock) comes from the shared apply-event RPC; the webhook is the fallback.
  await refetchAndApply(attempt, account).catch(() => false);
  if (!saved) throw new GatewayError(500, "refund_record_failed");
  return { amount };
}

/** Puts a CRM delivery back in the queue; the cron sends it (same idempotency key, so the CRM dedupes). */
export async function resendOutbox(orderId: string, outboxId: string, actor: Actor): Promise<void> {
  const { data: order } = await db().from("customer_orders").select("id, reference").eq("id", orderId).maybeSingle();
  if (!order) throw new GatewayError(404, "Not found");
  const { data, error } = await db().from("integration_outbox")
    .update({ status: "pending", attempts: 0, next_attempt_at: new Date().toISOString(), last_error: null })
    .eq("id", outboxId).eq("aggregate_id", orderId).eq("target", "crm").in("status", ["failed", "dead"]).select("id, event");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new GatewayError(409, "not_resendable");
  await audit(actor, order as Row, "outbox_resend", { outbox_id: outboxId, event: (data[0] as Row).event }, `resend ${String((data[0] as Row).event)} to CRM`);
}

const PAGE = 1000;
type Page = PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>;

/** Reads every row of a query; PostgREST silently caps a response at 1000 rows. `build` must have a stable order. */
export async function fetchAllRows(build: (from: number, to: number) => Page): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as Row[]));
    if ((data?.length ?? 0) < PAGE) return rows;
  }
}

/**
 * Loads the full snapshot (same shape as the CRM outbox) for many orders, in chunks.
 * `sensitive` adds contact, addresses and the unmasked company tax id; otherwise the tax id is masked.
 */
export async function loadExportOrders(ids: string[], sensitive = false): Promise<ExportOrder[]> {
  const out = new Map<string, ExportOrder>();
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100).filter(isUuid);
    if (chunk.length === 0) continue;
    const [orders, itemRows, attemptRows] = await Promise.all([
      db().from("customer_orders").select("*").in("id", chunk),
      fetchAllRows((from, to) => db().from("customer_order_items").select("*").in("order_id", chunk).order("order_id").order("position", { ascending: true }).order("id").range(from, to)),
      fetchAllRows((from, to) => db().from("payment_attempts").select("*").in("order_id", chunk).order("id").range(from, to)),
    ]);
    if (orders.error) throw new Error(orders.error.message);
    const orderRows = (orders.data ?? []) as Row[];
    const [{ data: companies }, accounts] = await Promise.all([
      db().from("customer_companies").select("id, crm_account_id, legal_name, trade_name, tax_id, tax_id_type, country_code").in("id", [...new Set(orderRows.map((o) => String(o.company_id)))]),
      accountsById([...new Set(attemptRows.map((a) => String(a.account_id)))]),
    ]);
    const companyById = new Map(((companies ?? []) as Row[]).map((c) => [String(c.id), c]));
    for (const order of orderRows) {
      const attempt = pickAttempt(order, attemptRows.filter((a) => a.order_id === order.id));
      const snapshot: OrderSnapshotInput = {
        order, items: itemRows.filter((it) => it.order_id === order.id),
        company: companyById.get(String(order.company_id)) ?? null, attempt,
        account: attempt ? (accounts.get(String(attempt.account_id)) ?? null) : null,
      };
      out.set(String(order.id), buildExportOrder(snapshot, sensitive));
    }
  }
  return ids.map((id) => out.get(id)).filter((o): o is ExportOrder => Boolean(o));
}

export async function auditExport(actor: Actor, count: number, format: string, orderId?: string, sensitive = false): Promise<void> {
  try {
    await addAuditLogDurable({
      userId: actor.id, userName: actor.name, action: "orders.export", module: "payments", resourceId: orderId,
      entityType: "order", details: `${count} order(s) as ${format}${sensitive ? " (sensitive data included)" : ""}`,
    });
  } catch (err) {
    console.error("cms_audit_logs insert failed:", err instanceof Error ? err.message : "unknown");
    if (sensitive) throw new GatewayError(500, "audit_failed"); // sensitive data never leaves without its audit row
  }
}
