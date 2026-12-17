import "server-only";

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { OrderStatus } from "@/lib/account/types";
import { availableActions } from "@/lib/account/order-lifecycle";
import { escapeIlike, nextDay } from "@/lib/cms/customers/list-query";
import { isUuid } from "@/lib/cms/customers/validation";
import type {
  AdminOrderDetail, AdminOrderEvent, AdminOrderItem, AdminOrderMessage, AdminOrderRow, AdminOrderVersion, CrmSyncStatus,
} from "@/lib/cms/orders/types";
import { ORDER_SORT_COLUMN, type OrderListQuery, type PublishInput } from "@/lib/cms/orders/validation";
import { CustomerServiceError, logCustomerAudit, markMessagesRead, replyMessage } from "@/lib/cms/server/customers.server";
import { notifyQuoted, notifyStatus } from "@/lib/cms/server/order-notify.server";
import { readMarketplaceShopConfig } from "@/lib/cms/server/marketplace-config.server";
import { listCmsUsersDurable } from "@/lib/cms/server/users.server";
import type { CmsUser } from "@/lib/cms/types";
import { getOrderPayment } from "@/lib/cms/orders/payments.server";
import { scheduleOrderStatusSync } from "@/lib/crm/order-status.server";
import { createServiceClient } from "@/lib/supabase/admin";

const db = (): SupabaseClient => createServiceClient();
type Actor = Pick<CmsUser, "id" | "name">;
type Row = Record<string, unknown>;

const BUCKET = "customer-documents";
const CLOSED = "(closed,cancelled,declined,expired,delivered)";
const PUBLISHABLE: OrderStatus[] = ["under_review", "revision_requested", "expired"];

const str = (v: unknown) => (typeof v === "string" && v ? v : null);
const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);
function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

const LIST_COLUMNS =
  "id, reference, status, kind, payment_status, total_amount, company_id, country_code, currency, assignee_id, assignee_name, needs_staff_action, quote_valid_until, current_quote_version, created_at, updated_at, company:customer_companies(legal_name, trade_name)";

type PaymentBrief = { gateway: string | null; accountSlug: string | null; accountLabel: string | null };
const NO_PAYMENT: PaymentBrief = { gateway: null, accountSlug: null, accountLabel: null };

function toRow(r: Row, itemCount: number, unread: number, pay: PaymentBrief = NO_PAYMENT): AdminOrderRow {
  const company = (r.company ?? {}) as { legal_name?: string; trade_name?: string | null };
  return {
    id: r.id as string,
    reference: r.reference as string,
    status: r.status as OrderStatus,
    companyId: r.company_id as string,
    companyName: company.trade_name || company.legal_name || "—",
    countryCode: r.country_code as string,
    currency: str(r.currency),
    kind: r.kind === "purchase" ? "purchase" : "rfq",
    paymentStatus: str(r.payment_status) ?? "none",
    totalAmount: num(r.total_amount),
    ...pay,
    itemCount,
    assigneeId: str(r.assignee_id),
    assigneeName: str(r.assignee_name),
    needsStaffAction: Boolean(r.needs_staff_action),
    unreadMessages: unread,
    quoteValidUntil: str(r.quote_valid_until),
    currentQuoteVersion: num(r.current_quote_version) ?? 0,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
  };
}

/** Order ids that have an attempt on the given gateway / receiving account (null = no payment filter). */
async function paymentFilterIds(query: OrderListQuery): Promise<string[] | null> {
  if (!query.gateway && !query.account) return null;
  let b = db().from("payment_attempts").select("order_id");
  if (query.gateway) b = b.eq("gateway", query.gateway);
  if (query.account) b = b.eq("account_id", query.account);
  const { data, error } = await b.limit(5000);
  fail(error);
  return [...new Set(((data ?? []) as { order_id: string }[]).map((r) => r.order_id))];
}

/** Applies every list filter (shared by the list and the filtered export). Null = nothing can match. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- PostgREST builder chaining (select shape varies per caller)
async function applyOrderFilters(builder: any, query: OrderListQuery, actor: Actor): Promise<any | null> {
  let b = builder;
  if (query.q) {
    const like = `%${escapeIlike(query.q)}%`;
    const { data, error } = await db().from("customer_companies").select("id")
      .or(`legal_name.ilike.${like},trade_name.ilike.${like}`).limit(200);
    fail(error);
    const companyIds = ((data ?? []) as { id: string }[]).map((c) => c.id);
    const clauses = [`reference.ilike.%${escapeIlike(query.q)}%`];
    if (companyIds.length > 0) clauses.push(`company_id.in.(${companyIds.join(",")})`);
    b = b.or(clauses.join(","));
  }
  if (query.status === "open") b = b.not("status", "in", CLOSED);
  else if (query.status === "action") b = b.eq("needs_staff_action", true);
  else if (query.status) b = b.eq("status", query.status);
  if (query.assignee === "unassigned") b = b.is("assignee_id", null);
  else if (query.assignee === "me") b = b.eq("assignee_id", actor.id);
  else if (query.assignee) b = b.eq("assignee_id", query.assignee);
  if (query.country) b = b.eq("country_code", query.country);
  if (query.kind) b = b.eq("kind", query.kind);
  if (query.paymentStatus) b = b.eq("payment_status", query.paymentStatus);
  const paid = await paymentFilterIds(query);
  if (paid) {
    if (paid.length === 0) return null;
    b = b.in("id", paid);
  }
  if (query.from) b = b.gte("created_at", `${query.from}T00:00:00.000Z`);
  if (query.to) b = b.lt("created_at", nextDay(query.to));
  return b;
}

/** Ids matching the list filters, newest first (capped); feeds the filtered export. */
export async function listFilteredOrderIds(query: OrderListQuery, actor: Actor, max: number): Promise<{ ids: string[]; truncated: boolean }> {
  const b = await applyOrderFilters(db().from("customer_orders").select("id"), query, actor);
  if (!b) return { ids: [], truncated: false };
  const { data, error } = await b.order("created_at", { ascending: false }).limit(max + 1);
  fail(error);
  const ids = ((data ?? []) as unknown as { id: string }[]).map((r) => r.id);
  return { ids: ids.slice(0, max), truncated: ids.length > max };
}

export async function listPaymentAccountOptions(): Promise<{ id: string; slug: string; label: string }[]> {
  const { data } = await db().from("payment_gateway_accounts").select("id, slug, legal_entity_name").order("slug");
  return ((data ?? []) as Row[]).map((a) => ({ id: a.id as string, slug: a.slug as string, label: (str(a.legal_entity_name) ?? (a.slug as string)) }));
}

export async function listAdminOrders(query: OrderListQuery, actor: Actor): Promise<{ items: AdminOrderRow[]; total: number }> {
  const filtered = await applyOrderFilters(db().from("customer_orders").select(LIST_COLUMNS, { count: "exact" }), query, actor);
  if (!filtered) return { items: [], total: 0 };
  const from = (query.page - 1) * query.limit;
  const { data, error, count } = await filtered
    .order(ORDER_SORT_COLUMN[query.sort], { ascending: query.dir === "asc", nullsFirst: false })
    .order("id", { ascending: true })
    .range(from, from + query.limit - 1);
  fail(error);
  const rows = (data ?? []) as unknown as Row[];
  const ids = rows.map((r) => r.id as string);
  const items = new Map<string, number>();
  const unread = new Map<string, number>();
  const pay = new Map<string, PaymentBrief>();
  if (ids.length > 0) {
    const [i, m, a] = await Promise.all([
      db().from("customer_order_items").select("order_id").in("order_id", ids).limit(5000),
      db().from("customer_order_messages").select("order_id").in("order_id", ids)
        .eq("author_type", "customer").is("read_by_staff_at", null).limit(5000),
      db().from("payment_attempts").select("order_id, attempt_no, gateway, account:payment_gateway_accounts(slug, legal_entity_name)")
        .in("order_id", ids).order("attempt_no", { ascending: true }),
    ]);
    fail(i.error);
    fail(m.error);
    fail(a.error);
    for (const r of (i.data ?? []) as { order_id: string }[]) items.set(r.order_id, (items.get(r.order_id) ?? 0) + 1);
    for (const r of (m.data ?? []) as { order_id: string }[]) unread.set(r.order_id, (unread.get(r.order_id) ?? 0) + 1);
    // Ascending by attempt: the last one per order wins (latest attempt).
    for (const r of (a.data ?? []) as unknown as { order_id: string; gateway: string; account: { slug?: string; legal_entity_name?: string } | null }[]) {
      pay.set(r.order_id, { gateway: r.gateway, accountSlug: r.account?.slug ?? null, accountLabel: r.account?.legal_entity_name || r.account?.slug || null });
    }
  }
  return { items: rows.map((r) => toRow(r, items.get(r.id as string) ?? 0, unread.get(r.id as string) ?? 0, pay.get(r.id as string))), total: count ?? rows.length };
}

export async function countOrdersNeedingAction(): Promise<number> {
  const { count, error } = await db().from("customer_orders").select("id", { count: "exact", head: true }).eq("needs_staff_action", true);
  fail(error);
  return count ?? 0;
}

export async function listAssignees(): Promise<{ id: string; name: string }[]> {
  return (await listCmsUsersDurable()).filter((u) => u.status === "active").map((u) => ({ id: u.id, name: u.name }));
}

async function readOrder(id: string): Promise<Row> {
  const { data, error } = await db().from("customer_orders").select("*, company:customer_companies(legal_name, trade_name)").eq("id", id).maybeSingle();
  fail(error);
  if (!data) throw new CustomerServiceError(404, "Order not found");
  return data as Row;
}

export async function getAdminOrder(id: string): Promise<AdminOrderDetail> {
  const order = await readOrder(id);
  const [items, versions, events, messages, payment] = await Promise.all([
    db().from("customer_order_items").select("id, sku, name, quantity, unit, unit_price, currency").eq("order_id", id).order("position"),
    db().from("customer_quote_versions")
      .select("id, version, status, currency, lines, total, customer_note, valid_until, document_path, published_by_label, published_at")
      .eq("order_id", id).neq("status", "draft").order("version", { ascending: false }),
    db().from("customer_order_events").select("id, kind, from_status, to_status, actor_type, actor_label, created_at").eq("order_id", id).order("created_at", { ascending: false }).limit(200),
    db().from("customer_order_messages").select("id, author_type, author_label, body, read_by_staff_at, created_at").eq("order_id", id).order("created_at").limit(500),
    getOrderPayment(id),
  ]);
  fail(items.error);
  fail(versions.error);
  fail(events.error);
  fail(messages.error);
  const rows = (items.data ?? []) as Row[];
  const base = toRow(order, rows.length, ((messages.data ?? []) as Row[]).filter((m) => m.author_type === "customer" && !m.read_by_staff_at).length);
  const status = base.status;
  const latest = payment?.attempts[0];
  return {
    ...base,
    gateway: latest?.gateway ?? null,
    accountSlug: latest?.accountSlug ?? null,
    accountLabel: latest?.legalEntityName ?? latest?.accountSlug ?? null,
    payment,
    contactName: str(order.contact_name),
    notes: str(order.notes),
    submissionId: str(order.submission_id),
    acceptedAt: str(order.accepted_at),
    crmSync: {
      status: order.crm_status_sync_status as CrmSyncStatus,
      attempts: num(order.crm_status_sync_attempts) ?? 0,
      lastError: str(order.crm_status_sync_last_error),
      syncedAt: str(order.crm_status_synced_at),
    },
    items: rows.map((r): AdminOrderItem => ({
      id: r.id as string, sku: r.sku as string, name: r.name as string, quantity: num(r.quantity) ?? 0,
      unit: str(r.unit), unitPrice: num(r.unit_price), currency: str(r.currency),
    })),
    versions: ((versions.data ?? []) as Row[]).map((v): AdminOrderVersion => ({
      id: v.id as string, version: num(v.version) ?? 0, status: v.status as AdminOrderVersion["status"],
      currency: str(v.currency), lines: Array.isArray(v.lines) ? (v.lines as AdminOrderVersion["lines"]) : [],
      total: num(v.total), customerNote: str(v.customer_note), validUntil: str(v.valid_until),
      hasDocument: Boolean(str(v.document_path)), publishedByLabel: str(v.published_by_label), publishedAt: str(v.published_at),
    })),
    events: ((events.data ?? []) as Row[]).map((e): AdminOrderEvent => ({
      id: e.id as string, kind: e.kind as string, fromStatus: (e.from_status as OrderStatus) ?? null,
      toStatus: (e.to_status as OrderStatus) ?? null, actorType: e.actor_type as AdminOrderEvent["actorType"],
      actorLabel: str(e.actor_label), createdAt: e.created_at as string,
    })),
    messages: ((messages.data ?? []) as Row[]).map((m): AdminOrderMessage => ({
      id: m.id as string, authorType: m.author_type as "customer" | "staff", authorLabel: str(m.author_label),
      body: m.body as string, readByStaffAt: str(m.read_by_staff_at), createdAt: m.created_at as string,
    })),
    actions: availableActions("staff", status),
    canPublish: PUBLISHABLE.includes(status),
    defaultValidityDays: await readMarketplaceShopConfig().then((c) => c.rfq.quoteValidityDays).catch(() => 15),
  };
}

function mapRpcError(message: string): CustomerServiceError | Error {
  if (/order_not_found/.test(message)) return new CustomerServiceError(404, "Order not found");
  if (/invalid_transition/.test(message)) return new CustomerServiceError(409, "Action not allowed from the current status");
  if (/invalid_validity|invalid_quote|22023/.test(message)) return new CustomerServiceError(422, "Invalid quote data");
  return new Error(message);
}

const orderRef = (o: Row) => ({ id: o.id as string, reference: o.reference as string, companyId: o.company_id as string });

/** After any status change: CRM sync is scheduled (never blocks) and the customer is notified (queued). */
function afterChange(o: Row) {
  scheduleOrderStatusSync(o.id as string);
}

export async function transitionOrder(id: string, action: string, actor: Actor): Promise<AdminOrderDetail> {
  const before = await readOrder(id);
  const { data, error } = await db().rpc("customer_order_transition", {
    p_order_id: id, p_action: action, p_payload: { actor_id: actor.id, actor_label: actor.name },
  });
  if (error) throw mapRpcError(error.message ?? "");
  const after = (data ?? {}) as Row;
  await logCustomerAudit(actor, before.company_id as string, "orders.transition", {
    targetType: "order", targetId: id, meta: { action, from: before.status, to: after.status }, entityLabel: before.reference as string,
    details: `${action}: ${before.status} -> ${after.status}`,
  });
  afterChange(before);
  if (action !== "close") await notifyStatus(orderRef(before), `${after.status}:${String(after.updated_at ?? "").slice(0, 16)}`);
  return getAdminOrder(id);
}

/** Uploads the PDF (service role, private bucket), then publishes through the RPC; removes the file on failure. */
export async function publishQuoteVersion(
  id: string,
  input: PublishInput,
  pdf: { bytes: Uint8Array } | null,
  actor: Actor
): Promise<AdminOrderDetail> {
  const order = await readOrder(id);
  if (!PUBLISHABLE.includes(order.status as OrderStatus)) throw new CustomerServiceError(409, "Action not allowed from the current status");
  const validityDays = input.validUntil
    ? null
    : (input.validityDays ?? (await readMarketplaceShopConfig()).rfq.quoteValidityDays);

  let documentPath: string | null = null;
  if (pdf) {
    documentPath = `company/${order.company_id}/orders/${id}/${randomUUID()}.pdf`;
    const up = await db().storage.from(BUCKET).upload(documentPath, pdf.bytes, { contentType: "application/pdf", upsert: false });
    if (up.error) throw new Error("upload_failed");
  }
  const { data, error } = await db().rpc("customer_publish_quote_version", {
    p: {
      order_id: id, currency: input.currency, lines: input.lines, total: input.total,
      customer_note: input.customerNote, valid_until: input.validUntil, validity_days: validityDays,
      document_path: documentPath, actor_id: isUuid(actor.id) ? actor.id : null, actor_label: actor.name,
    },
  });
  if (error) {
    if (documentPath) await db().storage.from(BUCKET).remove([documentPath]).catch(() => undefined);
    throw mapRpcError(error.message ?? "");
  }
  const res = (data ?? {}) as { version: number; valid_until: string };
  await logCustomerAudit(actor, order.company_id as string, "orders.quote.publish", {
    targetType: "order", targetId: id, meta: { version: res.version, withDocument: Boolean(documentPath) },
    entityLabel: order.reference as string, details: `quote v${res.version}`,
  });
  afterChange(order);
  await notifyQuoted(orderRef(order), { version: res.version, validUntil: res.valid_until, salesName: actor.name });
  return getAdminOrder(id);
}

/** 60 s signed URL for a version PDF, only for the order it belongs to. */
export async function getVersionDocumentUrl(orderId: string, versionId: string): Promise<string> {
  const order = await readOrder(orderId);
  const { data, error } = await db().from("customer_quote_versions").select("document_path").eq("id", versionId).eq("order_id", orderId).maybeSingle();
  fail(error);
  const path = str((data as { document_path?: string } | null)?.document_path);
  if (!path || !path.startsWith(`company/${order.company_id}/`)) throw new CustomerServiceError(404, "Document not found");
  const signed = await db().storage.from(BUCKET).createSignedUrl(path, 60);
  if (signed.error || !signed.data?.signedUrl) throw new Error("sign_failed");
  return signed.data.signedUrl;
}

export async function assignOrder(id: string, assigneeId: string | null, actor: Actor): Promise<void> {
  const order = await readOrder(id);
  let name: string | null = null;
  if (assigneeId) {
    const user = (await listAssignees()).find((u) => u.id === assigneeId);
    if (!user) throw new CustomerServiceError(422, "Unknown assignee");
    name = user.name;
  }
  const patch = { assignee_id: assigneeId, assignee_name: name };
  const { error } = await db().from("customer_orders").update(patch).eq("id", id);
  fail(error);
  // Keep the inbox lead in step so both views show the same owner.
  if (order.submission_id) await db().from("cms_form_submissions").update(patch).eq("id", order.submission_id as string);
  await logCustomerAudit(actor, order.company_id as string, "orders.assign", {
    targetType: "order", targetId: id, meta: { assigneeId }, entityLabel: order.reference as string,
  });
}

/** Staff reply on the order thread (signed with the staff name; the customer is notified by queue). */
export async function replyToOrder(id: string, body: string, actor: Actor) {
  const order = await readOrder(id);
  return replyMessage(order.company_id as string, id, body, actor);
}

export async function markOrderRead(id: string): Promise<void> {
  const order = await readOrder(id);
  await markMessagesRead(order.company_id as string, id);
}
