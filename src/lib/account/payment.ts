/** Pure helpers for the customer payment block (no secrets, no fees: only what the portal may show). */

export type PaymentAttemptSummary = {
  id: string;
  attemptNo: number;
  status: string;
  paymentType: string | null;
  paymentMethodId: string | null;
  expiresAt: string | null;
  approvedAt: string | null;
};

export type OrderPayment = {
  status: string;
  gateway: string | null;
  amount: number | null;
  currency: string | null;
  paidAt: string | null;
  attempts: PaymentAttemptSummary[];
};

export type PaymentMethodKind = "pix" | "boleto" | "card" | "other";
export type PaymentAction = { kind: "none" } | { kind: "retry" } | { kind: "view"; attemptId: string };

const OPEN = new Set(["created", "redirected", "pending"]);
const DEAD = new Set(["rejected", "expired", "cancelled"]);

export function latestAttempt(attempts: PaymentAttemptSummary[]): PaymentAttemptSummary | null {
  return attempts.reduce<PaymentAttemptSummary | null>((a, b) => (!a || b.attemptNo > a.attemptNo ? b : a), null);
}

/** Mercado Pago: bank_transfer is Pix, ticket is boleto, *_card is card. */
export function methodKind(a: Pick<PaymentAttemptSummary, "paymentType" | "paymentMethodId"> | null): PaymentMethodKind | null {
  if (!a) return null;
  const type = (a.paymentType ?? "").toLowerCase();
  if (a.paymentMethodId?.toLowerCase() === "pix" || type === "bank_transfer") return "pix";
  if (type === "ticket") return "boleto";
  if (type.endsWith("_card")) return "card";
  return type || a.paymentMethodId ? "other" : null;
}

/** What the order page offers: retry when nothing is payable in flight, a link to the return page when waiting on Pix/boleto. */
export function paymentAction(orderStatus: string, attempts: PaymentAttemptSummary[], now: number = Date.now()): PaymentAction {
  if (orderStatus !== "awaiting_payment") return { kind: "none" };
  const last = latestAttempt(attempts);
  if (!last || DEAD.has(last.status)) return { kind: "retry" };
  if (!OPEN.has(last.status)) return { kind: "none" };
  const expired = last.expiresAt ? Date.parse(last.expiresAt) <= now : false;
  return expired ? { kind: "retry" } : { kind: "view", attemptId: last.id };
}

/** Short, support-friendly reference of the attempt (the gateway ids stay server-side). */
export const paymentReference = (attemptId: string): string => attemptId.replace(/-/g, "").slice(0, 8).toUpperCase();
