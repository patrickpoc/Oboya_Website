import { ORDER_STATUSES, type OrderStatus } from "@/lib/account/types";
import { CUSTOMER_PAGE_SIZES, DEFAULT_CUSTOMER_PAGE_SIZE, MAX_CUSTOMER_SEARCH, isIsoDate } from "@/lib/cms/customers/list-query";
import { isUuid, type ParseResult } from "@/lib/cms/customers/validation";

export const ORDER_SORTS = ["created", "updated", "status", "reference", "validity"] as const;
export type OrderSort = (typeof ORDER_SORTS)[number];
export const ORDER_SORT_COLUMN: Record<OrderSort, string> = {
  created: "created_at",
  updated: "updated_at",
  status: "status",
  reference: "reference",
  validity: "quote_valid_until",
};

/** `open` = not finished; `action` = staff must act. */
export type OrderStatusFilter = "" | OrderStatus | "open" | "action";

export type OrderListQuery = {
  q: string;
  status: OrderStatusFilter;
  /** "" | "unassigned" | "me" | staff user id */
  assignee: string;
  country: string;
  /** "" | rfq | purchase */
  kind: string;
  paymentStatus: string;
  /** Gateway name (mercadopago | stripe). */
  gateway: string;
  /** Receiving account id. */
  account: string;
  from: string;
  to: string;
  sort: OrderSort;
  dir: "asc" | "desc";
  page: number;
  limit: number;
};

export const DEFAULT_ORDER_QUERY: OrderListQuery = {
  q: "", status: "", assignee: "", country: "", kind: "", paymentStatus: "", gateway: "", account: "", from: "", to: "",
  sort: "created", dir: "desc", page: 1, limit: DEFAULT_CUSTOMER_PAGE_SIZE,
};
export const ORDER_FILTER_KEYS = ["q", "status", "assignee", "country", "kind", "paymentStatus", "gateway", "account", "from", "to"] as const;

export const PAYMENT_STATUSES = [
  "none", "pending", "paid", "failed", "expired", "cancelled", "refunded", "partially_refunded", "charged_back", "in_mediation",
] as const;
export const PAYMENT_GATEWAYS = ["mercadopago", "stripe"] as const;

const oneOf = <T extends string>(value: string | null, allowed: readonly T[], fallback: T): T =>
  value !== null && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;

export function parseOrderListQuery(params: URLSearchParams | Record<string, string | undefined>): OrderListQuery {
  const get = (key: string): string | null =>
    params instanceof URLSearchParams ? params.get(key) : (params[key] ?? null);
  const rawLimit = Math.trunc(Number(get("limit")) || DEFAULT_CUSTOMER_PAGE_SIZE);
  const country = (get("country") ?? "").trim();
  const assignee = (get("assignee") ?? "").trim();
  const from = get("from") ?? "";
  const to = get("to") ?? "";
  return {
    q: (get("q") ?? "").trim().slice(0, MAX_CUSTOMER_SEARCH),
    status: oneOf(get("status"), ["", "open", "action", ...ORDER_STATUSES] as const, ""),
    assignee: assignee === "unassigned" || assignee === "me" || isUuid(assignee) ? assignee : "",
    country: /^[A-Za-z]{2}$/.test(country) ? country.toUpperCase() : "",
    kind: oneOf(get("kind"), ["", "rfq", "purchase"] as const, ""),
    paymentStatus: oneOf(get("paymentStatus"), ["", ...PAYMENT_STATUSES] as const, ""),
    gateway: oneOf(get("gateway"), ["", ...PAYMENT_GATEWAYS] as const, ""),
    account: isUuid(get("account") ?? "") ? (get("account") as string) : "",
    from: isIsoDate(from) ? from : "",
    to: isIsoDate(to) ? to : "",
    sort: oneOf(get("sort"), ORDER_SORTS, DEFAULT_ORDER_QUERY.sort),
    dir: oneOf(get("dir"), ["asc", "desc"], DEFAULT_ORDER_QUERY.dir),
    page: Math.max(1, Math.min(10_000, Math.trunc(Number(get("page")) || 1))),
    limit: (CUSTOMER_PAGE_SIZES as readonly number[]).includes(rawLimit) ? rawLimit : DEFAULT_CUSTOMER_PAGE_SIZE,
  };
}

export function pickOrderFilters(query: Partial<OrderListQuery>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of ORDER_FILTER_KEYS) if (query[key]) out[key] = query[key] as string;
  return out;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => Boolean(v) && typeof v === "object" && !Array.isArray(v);

const STAFF_ACTIONS = ["start_review", "cancel", "expire", "start_production", "ship", "deliver", "close"];

export function parseTransition(raw: unknown): ParseResult<string> {
  if (!isObj(raw) || typeof raw.action !== "string" || !STAFF_ACTIONS.includes(raw.action)) {
    return { ok: false, error: "Unknown action" };
  }
  return { ok: true, value: raw.action };
}

export type PublishInput = {
  lines: { sku: string; name: string; quantity: number; unit: string | null; unitPrice: number | null; total: number | null }[];
  currency: string;
  total: number | null;
  customerNote: string | null;
  /** Explicit expiry (ISO); otherwise `validityDays`. */
  validUntil: string | null;
  validityDays: number | null;
};

const money = (v: unknown): number | null | undefined => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 1e9 ? Math.round(n * 100) / 100 : undefined;
};

/**
 * Validates the quote payload against the order's own items (staff cannot add or change lines, only
 * price them). `total` is always recomputed here: null when any line is "on request".
 */
export function parsePublishPayload(
  raw: unknown,
  order: { items: { sku: string; name: string; quantity: number; unit: string | null }[]; currency: string | null },
  now = new Date()
): ParseResult<PublishInput> {
  if (!isObj(raw)) return { ok: false, error: "Invalid body" };
  if (!Array.isArray(raw.lines) || raw.lines.length !== order.items.length) {
    return { ok: false, error: "Every item needs a price line" };
  }
  const lines: PublishInput["lines"] = [];
  let total: number | null = 0;
  for (let i = 0; i < order.items.length; i++) {
    const item = order.items[i];
    const input = raw.lines[i];
    if (!isObj(input) || (input.sku !== undefined && input.sku !== item.sku)) {
      return { ok: false, error: "Lines must follow the order items" };
    }
    const unitPrice = money(input.unitPrice);
    if (unitPrice === undefined) return { ok: false, error: `Invalid price for ${item.sku}` };
    const lineTotal = unitPrice === null ? null : Math.round(unitPrice * item.quantity * 100) / 100;
    total = total === null || lineTotal === null ? null : Math.round((total + lineTotal) * 100) / 100;
    lines.push({ sku: item.sku, name: item.name, quantity: item.quantity, unit: item.unit, unitPrice, total: lineTotal });
  }
  const currency = (typeof raw.currency === "string" ? raw.currency : order.currency ?? "USD").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) return { ok: false, error: "currency must be ISO 4217" };

  let customerNote: string | null = null;
  if (raw.customerNote !== undefined && raw.customerNote !== null) {
    if (typeof raw.customerNote !== "string" || raw.customerNote.length > 5000) return { ok: false, error: "Note is too long" };
    customerNote = raw.customerNote.trim() || null;
  }
  let validUntil: string | null = null;
  let validityDays: number | null = null;
  if (typeof raw.validUntil === "string" && raw.validUntil) {
    const t = new Date(raw.validUntil).getTime();
    if (Number.isNaN(t) || t <= now.getTime() || t > now.getTime() + 366 * 86_400_000) {
      return { ok: false, error: "validUntil must be a future date within a year" };
    }
    validUntil = new Date(t).toISOString();
  } else if (raw.validityDays !== undefined && raw.validityDays !== null) {
    const d = Number(raw.validityDays);
    if (!Number.isInteger(d) || d < 1 || d > 120) return { ok: false, error: "validityDays must be 1-120" };
    validityDays = d;
  }
  return { ok: true, value: { lines, currency, total, customerNote, validUntil, validityDays } };
}

export const PDF_MAX_BYTES = 4 * 1024 * 1024; // serverless request body limit
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // "%PDF-"

/** Type, size and signature check (S23); the declared MIME type alone is never trusted. */
export function validatePdf(file: { type: string; size: number }, head: Uint8Array): string | null {
  if (file.type !== "application/pdf") return "Only PDF files are allowed";
  if (file.size <= 0 || file.size > PDF_MAX_BYTES) return "PDF must be at most 4 MB";
  if (!PDF_MAGIC.every((b, i) => head[i] === b)) return "File is not a valid PDF";
  return null;
}

export function parseAssigneePatch(raw: unknown): ParseResult<{ assigneeId: string | null }> {
  if (!isObj(raw) || !("assigneeId" in raw)) return { ok: false, error: "assigneeId is required" };
  if (raw.assigneeId === null || raw.assigneeId === "") return { ok: true, value: { assigneeId: null } };
  if (typeof raw.assigneeId !== "string" || raw.assigneeId.length > 80) return { ok: false, error: "Invalid assignee" };
  return { ok: true, value: { assigneeId: raw.assigneeId } };
}
