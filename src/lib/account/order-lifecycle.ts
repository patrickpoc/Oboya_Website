import type {
  CustomerActionKind, InboxStatus, OrderActor, OrderStatus, StaffActionKind,
} from "@/lib/account/types";

/** Mirrors public.customer_order_transition (the RPC stays the enforcer). */
const CUSTOMER: Partial<Record<CustomerActionKind, Partial<Record<OrderStatus, OrderStatus>>>> = {
  cancel: { submitted: "cancelled", under_review: "cancelled" },
  request_revision: { quoted: "revision_requested" },
  accept: { quoted: "accepted" },
  decline: { quoted: "declined" },
};
const STAFF: Partial<Record<StaffActionKind, Partial<Record<OrderStatus, OrderStatus>>>> = {
  start_review: { submitted: "under_review" },
  cancel: { submitted: "cancelled", under_review: "cancelled", awaiting_payment: "cancelled" },
  expire: { quoted: "expired" },
  start_production: { accepted: "in_production", paid: "in_production" },
  ship: { in_production: "shipped" },
  deliver: { shipped: "delivered" },
  close: { accepted: "closed", declined: "closed", cancelled: "closed", expired: "closed", delivered: "closed" },
};
// Staff also move quoted/revision_requested via publish-version (customer_publish_quote_version).

export function nextOrderStatus(actor: OrderActor, action: string, from: OrderStatus): OrderStatus | null {
  const table = (actor === "staff" ? STAFF : CUSTOMER) as Record<string, Partial<Record<OrderStatus, OrderStatus>> | undefined>;
  return table[action]?.[from] ?? null;
}

export function availableActions(actor: OrderActor, from: OrderStatus): string[] {
  const table = (actor === "staff" ? STAFF : CUSTOMER) as Record<string, Partial<Record<OrderStatus, OrderStatus>>>;
  return Object.keys(table).filter((a) => table[a][from]);
}

export const isClosedOrder = (s: OrderStatus) => s === "closed";
export const isOpenOrder = (s: OrderStatus) => !["closed", "cancelled", "declined", "expired", "delivered"].includes(s);
/** Customer must act when a quote is waiting. */
export const customerNeedsAction = (s: OrderStatus) => s === "quoted";
export const staffNeedsAction = (s: OrderStatus) => s === "submitted" || s === "revision_requested";

export function inboxStatusFor(s: OrderStatus): InboxStatus {
  if (s === "submitted") return "new";
  if (s === "under_review" || s === "revision_requested" || s === "awaiting_payment") return "in_progress";
  if (s === "quoted") return "replied";
  if (["accepted", "paid", "in_production", "shipped", "delivered"].includes(s)) return "converted";
  return "archived";
}

/** i18n key suffix (account.history.status.*) for the read-only history label. */
export function publicHistoryStatus(s: InboxStatus | "spam"): "received" | "inReview" | "replied" | "closedWon" | "closed" | null {
  switch (s) {
    case "new": return "received";
    case "in_progress": return "inReview";
    case "replied": return "replied";
    case "converted": return "closedWon";
    case "archived": return "closed";
    default: return null;
  }
}
