import type { MpPayment } from "./mercadopago.server";
import { mapMpStatus } from "./state-machine";
import type { AttemptStatus } from "./types";

const round2 = (n: number) => Math.round(n * 100) / 100;

export type ApplyEventPayload = {
  attempt_id: string;
  status: AttemptStatus;
  provider_payment_id: string;
  provider_status: string;
  provider_status_detail: string;
  payment_method_id: string;
  payment_type: string;
  installments: number | null;
  fee_amount: number | null;
  net_amount: number | null;
  refunded_amount: number;
  approved_at: string | null;
  expires_at: string | null;
  raw: Record<string, unknown>;
};

/** Reduces a re-fetched MP payment to the RPC payload. Payer data is never stored. */
export function toApplyEventPayload(attemptId: string, payment: MpPayment): ApplyEventPayload | null {
  const status = mapMpStatus(payment);
  if (!status) return null;
  const net = payment.transaction_details?.net_received_amount;
  const fees = (payment.fee_details ?? []).filter((f) => f.fee_payer === "collector").reduce((sum, f) => sum + Number(f.amount ?? 0), 0);
  return {
    attempt_id: attemptId,
    status,
    provider_payment_id: String(payment.id ?? ""),
    provider_status: String(payment.status ?? ""),
    provider_status_detail: String(payment.status_detail ?? ""),
    payment_method_id: String(payment.payment_method_id ?? ""),
    payment_type: String(payment.payment_type_id ?? ""),
    installments: Number.isInteger(payment.installments) ? (payment.installments as number) : null,
    fee_amount: typeof net === "number" ? round2(fees) : null,
    net_amount: typeof net === "number" ? round2(net) : null,
    refunded_amount: round2(Number(payment.transaction_amount_refunded ?? 0)),
    approved_at: payment.date_approved ?? null,
    expires_at: status === "pending" ? (payment.date_of_expiration ?? null) : null,
    raw: {
      id: payment.id,
      status: payment.status,
      status_detail: payment.status_detail,
      transaction_amount: payment.transaction_amount,
      transaction_amount_refunded: payment.transaction_amount_refunded,
      currency_id: payment.currency_id,
      payment_method_id: payment.payment_method_id,
      payment_type_id: payment.payment_type_id,
      installments: payment.installments,
      date_approved: payment.date_approved,
      date_of_expiration: payment.date_of_expiration,
      money_release_date: payment.money_release_date,
      fee_details: payment.fee_details,
      transaction_details: payment.transaction_details,
      external_reference: payment.external_reference,
    },
  };
}

/** attempt/amount/currency/external_reference guard; returns the failure code or null. */
export function checkPaymentMatchesAttempt(
  payment: MpPayment,
  attempt: { id: string; order_id: string; amount: number | string; currency: string }
): "attempt_mismatch" | "external_reference_mismatch" | "amount_mismatch" | "currency_mismatch" | null {
  // The payment must have been created by this exact attempt (preference metadata), not just the same order.
  if (String(payment.metadata?.attempt_id ?? "") !== attempt.id) return "attempt_mismatch";
  if (String(payment.external_reference ?? "") !== attempt.order_id) return "external_reference_mismatch";
  if (Math.round(Number(payment.transaction_amount) * 100) !== Math.round(Number(attempt.amount) * 100)) return "amount_mismatch";
  if (String(payment.currency_id ?? "") !== attempt.currency) return "currency_mismatch";
  return null;
}

const MP_HOSTS = [
  "mercadopago.com", "mercadopago.com.br", "mercadopago.com.ar", "mercadopago.com.mx",
  "mercadopago.com.co", "mercadopago.com.pe", "mercadopago.com.uy", "mercadopago.cl",
];

/** Checkout (init_point) and sandbox (sandbox.mercadopago.*) URLs only; anything else is never stored or returned. */
export function isAllowedMpRedirectUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return false;
    return MP_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
  } catch {
    return false;
  }
}
