import "server-only";
import { createServiceClient } from "@/lib/supabase/admin";
import { signLeadBody } from "./contract.mjs";

export const ORDER_EVENT_VERSION = 2;
export type OrderEventName = "order.created" | "order.paid" | "order.refunded" | "order.cancelled" | "order.status_changed";

type Json = Record<string, unknown>;
const num = (v: unknown): number | null => (v === null || v === undefined || v === "" || Number.isNaN(Number(v)) ? null : Number(v));
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

/** Raw rows as read from the database; kept loose on purpose. */
export type OrderSnapshotInput = {
  order: Json;
  items: Json[];
  company: Json | null;
  attempt: Json | null;
  account: Json | null;
};

export type OrderEventMeta = { event: OrderEventName; eventId: string; occurredAt: string };

/** Fixed key order so retries of the same event are byte-identical. Contact and addresses only when includePii. */
export function buildOrderEventBody(input: OrderSnapshotInput, meta: OrderEventMeta, includePii: boolean): string {
  const { order, items, company, attempt, account } = input;
  const alloc = (attempt?.allocation && typeof attempt.allocation === "object" ? attempt.allocation : null) as Json | null;
  const entities = Array.isArray(alloc?.entities) ? (alloc.entities as Json[]) : [];
  const fee = num(attempt?.fee_amount ?? order.fee_amount);
  const net = num(attempt?.net_amount ?? order.net_amount);
  const total = num(order.total_amount ?? attempt?.amount);
  const subtotal = items.reduce((sum, i) => sum + (num(i.unit_price) ?? 0) * (num(i.quantity) ?? 0), 0);
  const body = {
    version: ORDER_EVENT_VERSION,
    event: meta.event,
    eventId: meta.eventId,
    occurredAt: meta.occurredAt,
    order: {
      id: order.id,
      reference: order.reference,
      kind: order.kind ?? null,
      status: order.status,
      paymentStatus: order.payment_status ?? null,
      currency: str(order.currency),
      countryCode: str(order.country_code),
      totals: { subtotal: Math.round(subtotal * 100) / 100, total, fee, net, refunded: num(order.refunded_amount) ?? 0 },
      gateway: attempt
        ? {
            name: str(attempt.gateway),
            accountSlug: str(account?.slug),
            legalEntity: str(account?.legal_entity_name),
            environment: str(attempt.environment),
            paymentId: str(attempt.provider_payment_id),
            paymentMethod: str(attempt.payment_method_id),
            installments: num(attempt.installments),
            paidAt: str(attempt.approved_at) ?? str(order.paid_at),
          }
        : null,
      allocations: entities.map((e) => ({
        accountSlug: str(e.accountSlug),
        legalEntity: str(e.legalEntityName),
        amount: num(e.amount),
        percent: num(e.percent),
        skus: Array.isArray(e.skus) ? e.skus : [],
      })),
      mixedCart: attempt?.mixed_cart === true,
      company: company
        ? {
            id: company.id ?? null,
            crmAccountId: str(company.crm_account_id),
            legalName: str(company.legal_name),
            tradeName: str(company.trade_name),
            taxId: str(company.tax_id),
            taxIdType: str(company.tax_id_type),
            countryCode: str(company.country_code),
          }
        : null,
      contact: includePii ? { name: str(order.contact_name), email: str(order.contact_email), phone: str(order.contact_phone) } : null,
      lines: items.map((i) => {
        const meta = (i.meta && typeof i.meta === "object" ? i.meta : {}) as Json;
        return {
          sku: i.sku,
          name: i.name,
          quantity: num(i.quantity),
          unit: str(i.unit),
          unitPrice: num(i.unit_price),
          currency: str(i.currency) ?? str(order.currency),
          lineTotal: Math.round((num(i.unit_price) ?? 0) * (num(i.quantity) ?? 0) * 100) / 100,
          productId: str(meta.productId),
          variantId: str(meta.variantId),
        };
      }),
      shippingAddress: includePii ? (order.shipping_address ?? null) : null,
      billingAddress: includePii ? (order.billing_address ?? null) : null,
    },
  };
  return JSON.stringify(body);
}

export const orderEventsUrl = (): string | null => {
  const raw = (process.env.CRM_ORDER_EVENTS_URL || "").trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    const secure = url.protocol === "https:" || (process.env.NODE_ENV !== "production" && url.protocol === "http:");
    return secure ? url.toString() : null;
  } catch {
    return null;
  }
};

export const includePii = () => process.env.CRM_ORDERS_INCLUDE_PII?.trim() === "true";

/** Headers for one delivery; the same event always yields the same Idempotency-Key. */
export function signOrderEvent(secret: string, body: string, idempotencyKey: string, nowMs = Date.now()) {
  return {
    "Content-Type": "application/json",
    "X-Oboya-Signature": signLeadBody(secret, body, Math.floor(nowMs / 1000)),
    "Idempotency-Key": idempotencyKey,
  };
}

/** Reads the order, items, company, attempt and receiving account at send time. Null when the order is gone. */
export async function loadOrderSnapshot(orderId: string, attemptId?: string | null): Promise<OrderSnapshotInput | null> {
  const db = createServiceClient();
  const { data: order } = await db.from("customer_orders").select("*").eq("id", orderId).maybeSingle();
  if (!order) return null;
  const o = order as Json;
  const aid = attemptId || str(o.payment_attempt_id);
  const [{ data: items }, { data: company }, { data: attempt }] = await Promise.all([
    db.from("customer_order_items").select("*").eq("order_id", orderId).order("position", { ascending: true }),
    db.from("customer_companies").select("id, crm_account_id, legal_name, trade_name, tax_id, tax_id_type, country_code").eq("id", o.company_id as string).maybeSingle(),
    aid ? db.from("payment_attempts").select("*").eq("id", aid).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const a = (attempt as Json | null) ?? null;
  const { data: account } = a?.account_id
    ? await db.from("payment_gateway_accounts").select("slug, legal_entity_name").eq("id", a.account_id as string).maybeSingle()
    : { data: null };
  return { order: o, items: (items ?? []) as Json[], company: (company as Json | null) ?? null, attempt: a, account: (account as Json | null) ?? null };
}
