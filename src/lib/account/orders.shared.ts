import type { OrderStatus } from "@/lib/account/types";
import { ORDER_STATUSES } from "@/lib/account/types";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: string) => UUID_RE.test(v);
export const isOrderStatus = (v: unknown): v is OrderStatus => typeof v === "string" && (ORDER_STATUSES as readonly string[]).includes(v);

/** Search terms are references or SKUs: keep only the characters those can contain. */
export function normalizeOrderSearch(raw: string | null | undefined): string {
  return (raw ?? "").replace(/[^A-Za-z0-9\-_. ]/g, "").trim().slice(0, 40);
}

export type OrderListFilter = "all" | "open" | "action" | "closed";
export const ORDER_LIST_FILTERS: OrderListFilter[] = ["all", "open", "action", "closed"];
export const isOrderListFilter = (v: unknown): v is OrderListFilter => ORDER_LIST_FILTERS.includes(v as OrderListFilter);

const OPEN: OrderStatus[] = ["submitted", "under_review", "quoted", "revision_requested", "accepted", "in_production", "shipped", "awaiting_payment", "paid"];
const CLOSED: OrderStatus[] = ["declined", "expired", "cancelled", "delivered", "closed"];
export function statusesForFilter(filter: OrderListFilter): OrderStatus[] | null {
  if (filter === "open") return OPEN;
  if (filter === "closed") return CLOSED;
  if (filter === "action") return ["quoted", "awaiting_payment"];
  return null;
}
