import { isAllowedMpRedirectUrl } from "@/lib/shop/payments/mercadopago-map";
import type { IneligibleReason, PayableLine } from "@/lib/shop/payments/types";

type CartLine = {
  productId: string;
  variantId: string | null;
  sku: string;
  quantity: number;
  sample: boolean;
  saleMode: PayableLine["saleMode"];
  unitPrice: number | null;
};

/** Client cart line to the eligibility shape (the server recomputes everything from ids and quantities). */
export function toPayableLines(items: CartLine[]): PayableLine[] {
  return items.map(({ productId, variantId, sku, quantity, sample, saleMode, unitPrice }) => ({
    productId,
    variantId,
    sku,
    quantity,
    sample,
    saleMode,
    unitPrice,
  }));
}

/** Reasons worth showing next to the buttons; "no gateway for this market" is not actionable for the buyer. */
export function isVisibleReason(reason: IneligibleReason): boolean {
  return reason !== "disabled" && reason !== "market_not_supported";
}

export type ReturnView = "processing" | "approved" | "pending" | "failed" | "expired" | "refunded" | "disputed";

/** Maps the attempt status stored in the database (never URL params) to the return page state. */
export function returnView(status: string): ReturnView {
  switch (status) {
    case "approved":
      return "approved";
    case "pending":
      return "pending";
    case "rejected":
      return "failed";
    case "expired":
    case "cancelled":
      return "expired";
    case "refunded":
    case "partially_refunded":
      return "refunded";
    case "charged_back":
    case "in_mediation":
      return "disputed";
    default:
      return "processing";
  }
}

export const isRetryable = (view: ReturnView) => view === "failed" || view === "expired";

/** Which poll cadence to use; null stops polling. */
export function pollDelayMs(view: ReturnView, elapsedMs: number): number | null {
  if (view === "processing") return elapsedMs < 60_000 ? 2000 : null;
  if (view === "pending") return 10_000;
  return null;
}

export type PayErrorKey = "generic" | "gateway" | "stock" | "rate" | "profile" | "inProgress" | "tooManyAttempts" | "alreadyPaid" | "moq" | "amountMismatch" | "invalidOrder";

export function errorKey(status: number, code: string | undefined): PayErrorKey {
  if (code === "payment_in_progress") return "inProgress";
  if (code === "too_many_open_attempts") return "tooManyAttempts";
  if (code === "already_paid") return "alreadyPaid";
  if (code === "insufficient_stock" || code === "qty_exceeds_stock" || code === "product_unavailable") return "stock";
  if (code === "below_moq") return "moq";
  if (code === "amount_mismatch") return "amountMismatch";
  if (code === "invalid_order") return "invalidOrder";
  if (code === "gateway_error") return "gateway";
  if (code === "rate_limited" || status === 429) return "rate";
  if (code === "profile_incomplete") return "profile";
  return "generic";
}

export type IntentKey = { sig: string; key: string } | null;

/** Cart identity for the idempotency key: a new key is needed whenever any of this changes. */
export function intentSignature(lines: { productId: string; variantId?: string | null; quantity: number }[], currency: string): string {
  return `${currency}|${lines.map((l) => `${l.productId}:${l.variantId ?? ""}:${l.quantity}`).sort().join(",")}`;
}

/** Reuses the key while the signature is unchanged (double clicks, retries after transient errors); otherwise mints one. */
export function resolveIntentKey(prev: IntentKey, sig: string, gen: () => string = () => crypto.randomUUID()): { sig: string; key: string } {
  return prev && prev.sig === sig ? prev : { sig, key: gen() };
}

/**
 * Keep the key when the same intent may still be running or the failure was transient (network, 5xx other than gateway,
 * 429, in-progress); drop it after a definitive rejection so the next attempt is a new intent.
 */
export function keepKeyAfterFailure(status: number | null, code: string | undefined): boolean {
  if (status === null) return true;
  if (code === "payment_in_progress" || code === "too_many_open_attempts" || status === 429) return true;
  if (code === "gateway_error") return false;
  return status >= 500;
}

export type PayOutcome =
  | { kind: "redirect"; url: string }
  | { kind: "testConfirm" }
  | { kind: "error"; key: PayErrorKey; keepKey: boolean };

/** Interprets the checkout endpoint response: redirect, test-mode confirmation (409) or an error. */
export function classifyPayResponse(status: number, data: { redirectUrl?: string; error?: string }): PayOutcome {
  if (status >= 200 && status < 300 && typeof data.redirectUrl === "string" && isAllowedMpRedirectUrl(data.redirectUrl)) {
    return { kind: "redirect", url: data.redirectUrl };
  }
  if (data.error === "test_confirmation_required") return { kind: "testConfirm" };
  return { kind: "error", key: errorKey(status, data.error), keepKey: keepKeyAfterFailure(status, data.error) };
}

/** Stable RFQ error codes returned by /api/shop/rfq; each has copy under checkout.errors. */
export const RFQ_ERROR_CODES = [
  "product_unavailable",
  "qty_exceeds_stock",
  "below_moq",
  "no_price",
  "duplicate_sample",
  "sample_too_large",
  "qty_too_large",
  "rate_limited",
  "company_blocked",
  "profile_incomplete",
  "captcha_failed",
  "invalid",
] as const;
export type RfqErrorCode = (typeof RFQ_ERROR_CODES)[number];
export const isRfqErrorCode = (code: string): code is RfqErrorCode => (RFQ_ERROR_CODES as readonly string[]).includes(code);
