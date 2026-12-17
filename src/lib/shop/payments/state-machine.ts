import type { AttemptStatus } from "./types";

/** Mirrors public.payment_status_rank in 2026121703_payments_rpcs.sql. */
export const ATTEMPT_RANK: Record<AttemptStatus, number> = {
  created: 0,
  redirected: 1,
  pending: 2,
  rejected: 2,
  expired: 3,
  cancelled: 3,
  approved: 4,
  in_mediation: 5,
  partially_refunded: 6,
  refunded: 7,
  charged_back: 8,
};

/** A card rejection is not terminal: the buyer may retry another method inside the same live preference. */
export const TERMINAL_FAILURE: readonly AttemptStatus[] = ["expired", "cancelled"];

/** An event is stale when it would move the attempt backwards (or sideways); pending <-> rejected may alternate. */
export function isStaleTransition(current: AttemptStatus, next: AttemptStatus): boolean {
  const a = ATTEMPT_RANK[current];
  const b = ATTEMPT_RANK[next];
  const retry = (s: AttemptStatus) => s === "pending" || s === "rejected";
  return b < a || (b === a && current !== next && !(retry(current) && retry(next)));
}

export type MpPaymentLike = {
  status?: unknown;
  status_detail?: unknown;
  transaction_amount?: unknown;
  transaction_amount_refunded?: unknown;
};

function num(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

/** Maps a Mercado Pago payment to our attempt status; null for statuses we do not know (ignored). */
export function mapMpStatus(payment: MpPaymentLike): AttemptStatus | null {
  const status = String(payment.status ?? "");
  const refunded = num(payment.transaction_amount_refunded);
  const amount = num(payment.transaction_amount);
  switch (status) {
    case "approved":
      if (refunded > 0) return amount > 0 && refunded + 0.005 < amount ? "partially_refunded" : "refunded";
      return "approved";
    case "authorized":
    case "pending":
    case "in_process":
      return "pending";
    case "rejected":
      return "rejected";
    case "cancelled":
      return String(payment.status_detail ?? "") === "expired" ? "expired" : "cancelled";
    case "refunded":
      return "refunded";
    case "charged_back":
      return "charged_back";
    case "in_mediation":
      return "in_mediation";
    default:
      return null;
  }
}
