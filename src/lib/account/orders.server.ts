import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  OrderDetail, OrderEvent, OrderItem, OrderMessage, OrderStatus, OrderSummary, QuoteLine, QuoteVersion, ReorderResult,
} from "@/lib/account/types";
import { isOrderStatus, isUuid, normalizeOrderSearch, statusesForFilter, type OrderListFilter } from "@/lib/account/orders.shared";
import type { PaymentAttemptSummary } from "@/lib/account/payment";
import { readProducts } from "@/lib/cms/server/products.server";
import { sortedColorVariants } from "@/lib/shop/color-variants";
import { clampQuantity, getProductMoq, MAX_QUANTITY } from "@/lib/shop/quantity";
import { createClient } from "@/lib/supabase/server";

type Row = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export { isUuid, isOrderStatus, normalizeOrderSearch, ORDER_LIST_FILTERS, isOrderListFilter, statusesForFilter } from "@/lib/account/orders.shared";
export type { OrderListFilter } from "@/lib/account/orders.shared";

function mapSummary(r: Row, itemCount: number, unread: number): OrderSummary {
  return {
    id: r.id as string,
    reference: r.reference as string,
    status: r.status as OrderStatus,
    countryCode: r.country_code as string,
    currency: str(r.currency),
    itemCount,
    quoteValidUntil: str(r.quote_valid_until),
    currentQuoteVersion: num(r.current_quote_version) ?? 0,
    unreadMessages: unread,
    createdAt: r.created_at as string,
    updatedAt: (r.updated_at as string) ?? (r.created_at as string),
  };
}

function mapItem(r: Row): OrderItem {
  const meta = obj(r.meta);
  return {
    id: r.id as string,
    position: num(r.position) ?? 0,
    sku: r.sku as string,
    name: r.name as string,
    quantity: num(r.quantity) ?? 0,
    unit: str(r.unit),
    unitPrice: num(r.unit_price),
    currency: str(r.currency),
    productId: str(meta.productId) ?? (r.sku as string),
    variantId: str(meta.variantId),
    image: str(meta.image),
  };
}

function mapVersion(r: Row): QuoteVersion {
  const lines = Array.isArray(r.lines) ? (r.lines as unknown[]).map((l) => {
    const o = obj(l);
    return { sku: str(o.sku) ?? undefined, name: str(o.name) ?? undefined, quantity: num(o.quantity) ?? undefined,
      unitPrice: num(o.unitPrice ?? o.unit_price), total: num(o.total ?? o.lineTotal) } satisfies QuoteLine;
  }) : [];
  return {
    id: r.id as string,
    version: num(r.version) ?? 0,
    status: r.status as QuoteVersion["status"],
    currency: str(r.currency),
    lines,
    total: num(r.total),
    customerNote: str(r.customer_note),
    validUntil: str(r.valid_until),
    hasDocument: Boolean(str(r.document_path)),
    publishedByLabel: str(r.published_by_label),
    publishedAt: str(r.published_at),
  };
}

function mapEvent(r: Row): OrderEvent {
  return {
    id: r.id as string,
    kind: r.kind as string,
    fromStatus: isOrderStatus(r.from_status) ? r.from_status : null,
    toStatus: isOrderStatus(r.to_status) ? r.to_status : null,
    actorType: r.actor_type as OrderEvent["actorType"],
    actorLabel: str(r.actor_label),
    meta: obj(r.meta),
    createdAt: r.created_at as string,
  };
}

export function mapMessage(r: Row): OrderMessage {
  return {
    id: r.id as string,
    authorType: r.author_type as OrderMessage["authorType"],
    authorLabel: str(r.author_label),
    body: r.body as string,
    readByCustomerAt: str(r.read_by_customer_at),
    createdAt: r.created_at as string,
  };
}

const ORDER_COLS = "id,payment_status,payment_gateway,total_amount,paid_at,reference,status,company_id,country_code,currency,notes,assignee_name,current_quote_version,quote_valid_until,accepted_at,closed_at,created_at,updated_at";

async function unreadByOrder(db: SupabaseClient, orderIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!orderIds.length) return out;
  const { data } = await db.from("customer_order_messages").select("order_id")
    .in("order_id", orderIds).eq("author_type", "staff").is("read_by_customer_at", null);
  for (const m of data ?? []) out.set(m.order_id as string, (out.get(m.order_id as string) ?? 0) + 1);
  return out;
}

/** Orders visible to the caller (RLS), newest first. `q` matches the reference or an item SKU. */
export async function listOrders(opts: { filter?: OrderListFilter; q?: string; limit?: number } = {}): Promise<OrderSummary[]> {
  const db = await createClient();
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100);
  const q = normalizeOrderSearch(opts.q);
  let query = db.from("customer_orders").select(`${ORDER_COLS},customer_order_items(id)`).order("created_at", { ascending: false }).limit(limit);
  const statuses = statusesForFilter(opts.filter ?? "all");
  if (statuses) query = query.in("status", statuses);
  if (q) {
    const { data: hits } = await db.from("customer_order_items").select("order_id").ilike("sku", `%${q}%`).limit(200);
    const ids = Array.from(new Set((hits ?? []).map((h) => h.order_id as string)));
    const parts = [`reference.ilike.%${q}%`];
    if (ids.length) parts.push(`id.in.(${ids.join(",")})`);
    query = query.or(parts.join(","));
  }
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Row[];
  const unread = await unreadByOrder(db, rows.map((r) => r.id as string));
  return rows.map((r) => mapSummary(r, Array.isArray(r.customer_order_items) ? r.customer_order_items.length : 0, unread.get(r.id as string) ?? 0));
}

/** Full order (items, published versions, events, messages) or null when not visible to the caller. */
export async function loadOrderDetail(idOrReference: string, userId: string): Promise<OrderDetail | null> {
  const db = await createClient();
  const base = db.from("customer_orders").select(ORDER_COLS);
  const { data: order } = await (isUuid(idOrReference) ? base.eq("id", idOrReference) : base.eq("reference", idOrReference)).maybeSingle();
  if (!order) return null;
  const o = order as Row;
  const id = o.id as string;
  const [items, versions, events, messages, member, attempts] = await Promise.all([
    db.from("customer_order_items").select("id,position,sku,name,quantity,unit,unit_price,currency,meta").eq("order_id", id).order("position"),
    db.from("customer_quote_versions").select("id,version,status,currency,lines,total,customer_note,valid_until,document_path,published_by_label,published_at")
      .eq("order_id", id).neq("status", "draft").order("version", { ascending: false }),
    db.from("customer_order_events").select("id,kind,from_status,to_status,actor_type,actor_label,meta,created_at").eq("order_id", id).order("created_at"),
    db.from("customer_order_messages").select("id,author_type,author_label,body,read_by_customer_at,created_at").eq("order_id", id).order("created_at"),
    db.from("company_members").select("role").eq("company_id", o.company_id as string).eq("user_id", userId).eq("status", "active").maybeSingle(),
    // Column-level grant: members only read the safe subset (no fees, payer or provider ids).
    db.from("payment_attempts").select("id,attempt_no,status,payment_type,payment_method_id,amount,currency,expires_at,approved_at")
      .eq("order_id", id).order("attempt_no", { ascending: false }).limit(10),
  ]);
  const attemptRows = (attempts.data ?? []) as Row[];
  const payment: OrderDetail["payment"] = str(o.payment_status) && o.payment_status !== "none" || attemptRows.length
    ? {
        status: str(o.payment_status) ?? "none",
        gateway: str(o.payment_gateway),
        amount: num(o.total_amount) ?? num(attemptRows[0]?.amount),
        currency: str(o.currency),
        paidAt: str(o.paid_at),
        attempts: attemptRows.map((a): PaymentAttemptSummary => ({
          id: a.id as string, attemptNo: num(a.attempt_no) ?? 0, status: a.status as string, paymentType: str(a.payment_type),
          paymentMethodId: str(a.payment_method_id), expiresAt: str(a.expires_at), approvedAt: str(a.approved_at),
        })),
      }
    : null;
  const msgs = ((messages.data ?? []) as Row[]).map(mapMessage);
  const unread = msgs.filter((m) => m.authorType === "staff" && !m.readByCustomerAt).length;
  const role = (member.data?.role as string | undefined) ?? null;
  return {
    ...mapSummary(o, items.data?.length ?? 0, unread),
    companyId: o.company_id as string,
    notes: str(o.notes),
    assigneeName: str(o.assignee_name),
    acceptedAt: str(o.accepted_at),
    closedAt: str(o.closed_at),
    items: ((items.data ?? []) as Row[]).map(mapItem),
    versions: ((versions.data ?? []) as Row[]).map(mapVersion),
    events: ((events.data ?? []) as Row[]).map(mapEvent),
    messages: msgs,
    payment,
    canAct: role === "owner" || role === "admin" || role === "buyer",
  };
}

/** Orders waiting on the customer (quoted) plus orders with unread staff messages, distinct. */
export async function countActionNeeded(): Promise<{ actionNeeded: number; quoted: number; unreadMessages: number }> {
  const db = await createClient();
  const [quotedRes, unreadRes] = await Promise.all([
    db.from("customer_orders").select("id").eq("status", "quoted").limit(500),
    db.from("customer_order_messages").select("order_id").eq("author_type", "staff").is("read_by_customer_at", null).limit(500),
  ]);
  const quoted = (quotedRes.data ?? []).map((r) => r.id as string).filter(Boolean);
  const unreadOrders = new Set((unreadRes.data ?? []).map((r) => r.order_id as string));
  const all = new Set([...quoted, ...unreadOrders]);
  return { actionNeeded: all.size, quoted: quoted.length, unreadMessages: (unreadRes.data ?? []).length };
}

/**
 * Re-validates previously requested lines against the live catalogue: unknown, unpublished or
 * market-disabled products are skipped; quantities are clamped to MOQ/limits. Prices are never copied.
 */
export async function buildReorder(
  lines: Array<{ productId: string | null; variantId: string | null; sku: string | null; name: string; quantity: number }>,
  countryCode: string | null
): Promise<ReorderResult> {
  const products = await readProducts({ includeDeleted: false, fields: "list", skipPurge: true, source: "api/account/reorder" });
  const published = new Map(products.filter((p) => p.status === "published" && !p.deletedAt).map((p) => [p.id, p]));
  const bySku = new Map(products.filter((p) => p.status === "published" && !p.deletedAt).map((p) => [p.sku, p]));
  const out: ReorderResult = { items: [], skipped: [], countryCode };
  for (const line of lines) {
    const product = (line.productId && published.get(line.productId)) || (line.sku && bySku.get(line.sku)) || null;
    const enabled = product ? (product.enabledCountries ?? product.availability) : null;
    if (!product || (countryCode && enabled && !enabled[countryCode])) {
      out.skipped.push({ sku: line.sku ?? line.productId ?? "", name: line.name });
      continue;
    }
    const variantId = line.variantId && sortedColorVariants(product).some((v) => v.id === line.variantId) ? line.variantId : null;
    const quantity = clampQuantity(Number(line.quantity) || 0, getProductMoq(product), MAX_QUANTITY);
    out.items.push({ productId: product.id, variantId, quantity, sku: product.sku, name: line.name });
  }
  return out;
}
