import "server-only";

import { isMockGateway } from "./mock-gateway";
import type { AccountSettings, PayableLine } from "./types";

const API = "https://api.mercadopago.com";
const TIMEOUT_MS = 12_000;

export class MercadoPagoError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message);
  }
}

async function mp<T>(accessToken: string, path: string, init: { method?: string; body?: unknown; idempotencyKey?: string } = {}): Promise<T> {
  const headers: Record<string, string> = { Authorization: `Bearer ${accessToken}`, Accept: "application/json" };
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  if (init.idempotencyKey) headers["X-Idempotency-Key"] = init.idempotencyKey;
  const response = await fetch(`${API}${path}`, {
    method: init.method ?? (init.body === undefined ? "GET" : "POST"),
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  if (!response.ok) {
    // Status only: never echo the response body or headers (may carry payer data / tokens).
    throw new MercadoPagoError(response.status, `Mercado Pago ${init.method ?? "GET"} ${path.split("?")[0]} failed (${response.status})`);
  }
  return (await response.json()) as T;
}

export type MpPayment = {
  id?: number | string;
  status?: string;
  status_detail?: string;
  external_reference?: string | null;
  transaction_amount?: number;
  transaction_amount_refunded?: number;
  currency_id?: string;
  payment_method_id?: string;
  payment_type_id?: string;
  installments?: number;
  date_approved?: string | null;
  date_of_expiration?: string | null;
  money_release_date?: string | null;
  fee_details?: Array<{ type?: string; amount?: number; fee_payer?: string }>;
  transaction_details?: { net_received_amount?: number; total_paid_amount?: number };
  metadata?: Record<string, unknown> | null;
  refunds?: Array<{ id?: number | string; amount?: number; status?: string }>;
};

const MP_ID = /^\d{1,20}$/;

// Mock gateway (PAYMENTS_MOCK_GATEWAY): preferences live in memory; payment id 900000000000 + n is the approved
// payment of the n-th preference, so a signed test webhook with that data.id settles the attempt.
const MOCK_BASE = 900_000_000_000;
const mockPreferences: Array<{ attemptId: string; orderId: string; amount: number; currency: string }> = [];

function mockPayment(n: number): MpPayment | null {
  const pref = mockPreferences[n - 1];
  if (!pref) return null;
  return {
    id: MOCK_BASE + n,
    status: "approved",
    external_reference: pref.orderId,
    transaction_amount: pref.amount,
    currency_id: pref.currency,
    payment_method_id: "visa",
    payment_type_id: "credit_card",
    installments: 1,
    date_approved: new Date().toISOString(),
    metadata: { attempt_id: pref.attemptId },
  };
}

export async function getMpPayment(accessToken: string, paymentId: string): Promise<MpPayment> {
  if (!MP_ID.test(paymentId)) throw new MercadoPagoError(400, "Invalid payment id");
  if (isMockGateway()) {
    const payment = mockPayment(Number(paymentId) - MOCK_BASE);
    if (!payment) throw new MercadoPagoError(404, "Mock payment not found");
    return payment;
  }
  return mp<MpPayment>(accessToken, `/v1/payments/${paymentId}`);
}

export async function getMpChargebackPaymentIds(accessToken: string, chargebackId: string): Promise<string[]> {
  if (!MP_ID.test(chargebackId)) throw new MercadoPagoError(400, "Invalid chargeback id");
  const cb = await mp<{ payments?: Array<number | string> }>(accessToken, `/v1/chargebacks/${chargebackId}`);
  return (cb.payments ?? []).map(String).filter((id) => MP_ID.test(id));
}

/** ISO 8601 with an explicit offset, as MP expects. */
function mpDate(date: Date): string {
  return date.toISOString().replace("Z", "+00:00");
}

export type PreferenceInput = {
  accessToken: string;
  idempotencyKey: string;
  attemptId: string;
  orderId: string;
  accountSlug: string;
  lines: PayableLine[];
  currency: string;
  payer: { email: string; name?: string; identification?: { type: "CPF" | "CNPJ"; number: string } };
  settings: AccountSettings;
  statementDescriptor: string;
  baseUrl: string;
  locale: string;
  /** "test" accounts use the sandbox checkout and never send payer data (see buildPreferenceBody). */
  environment?: "test" | "live";
  now?: Date;
};

export function buildPreferenceBody(input: PreferenceInput) {
  const now = input.now ?? new Date();
  const preferenceMinutes = Math.min(Math.max(input.settings.preference_expiration_minutes ?? 60, 10), 1440);
  const boletoDays = Math.min(Math.max(input.settings.boleto_expiration_days ?? 3, 1), 30);
  const pixMinutes = Math.min(Math.max(input.settings.pix_expiration_minutes ?? 30, 5), 1440);
  const returnUrl = (outcome: string) =>
    `${input.baseUrl}/${input.locale}/checkout/return/${input.attemptId}?outcome=${outcome}`;
  const excluded = (input.settings.excluded_payment_types ?? []).filter((id) => /^[a-z_]{2,30}$/.test(id));
  // A preference carries ONE date_of_expiration, shared by every offline method (Pix and boleto). With boleto
  // enabled it must stay the boleto window (a 30 min boleto is unusable), so Pix then lives as long as the
  // boleto; with boleto (type "ticket") excluded it is the shorter pix_expiration_minutes.
  const offlineExpiry = excluded.includes("ticket")
    ? new Date(now.getTime() + pixMinutes * 60_000)
    : new Date(now.getTime() + boletoDays * 86_400_000);
  return {
    items: input.lines.map((line) => ({
      id: line.sku,
      title: (line.name ?? line.sku).slice(0, 250),
      quantity: line.quantity,
      unit_price: line.unitPrice,
      currency_id: input.currency,
      category_id: "others",
    })),
    // Sandbox: a real buyer e-mail/CPF clashes with MP test users ("cannot pay with a test user"), so the test
    // environment sends only the name; the buyer types their test-user data in the MP checkout.
    payer:
      input.environment === "test"
        ? { ...(input.payer.name ? { name: input.payer.name } : {}) }
        : {
            email: input.payer.email,
            ...(input.payer.name ? { name: input.payer.name } : {}),
            ...(input.payer.identification ? { identification: input.payer.identification } : {}),
          },
    external_reference: input.orderId,
    notification_url: `${input.baseUrl}/api/shop/payments/webhooks/mercadopago/${input.accountSlug}?source_news=webhooks`,
    back_urls: { success: returnUrl("success"), pending: returnUrl("pending"), failure: returnUrl("failure") },
    auto_return: "approved",
    ...(input.statementDescriptor ? { statement_descriptor: input.statementDescriptor.slice(0, 13) } : {}),
    expires: true,
    expiration_date_from: mpDate(now),
    expiration_date_to: mpDate(new Date(now.getTime() + preferenceMinutes * 60_000)),
    date_of_expiration: mpDate(offlineExpiry),
    payment_methods: {
      installments: Math.min(Math.max(input.settings.installments_max ?? 12, 1), 12),
      excluded_payment_types: excluded.map((id) => ({ id })),
    },
    metadata: { attempt_id: input.attemptId, order_id: input.orderId, account_slug: input.accountSlug },
  };
}

export async function createMpPreference(input: PreferenceInput): Promise<{ id: string; redirectUrl: string }> {
  if (isMockGateway()) {
    mockPreferences.push({
      attemptId: input.attemptId,
      orderId: input.orderId,
      amount: input.lines.reduce((sum, l) => sum + Math.round(l.quantity * (l.unitPrice ?? 0) * 100) / 100, 0),
      currency: input.currency,
    });
    return { id: `mock-pref-${input.attemptId}`, redirectUrl: `https://sandbox.mercadopago.com.br/mock/checkout?pref_id=${input.attemptId}` };
  }
  const result = await mp<{ id?: string; init_point?: string; sandbox_init_point?: string }>(input.accessToken, "/checkout/preferences", {
    body: buildPreferenceBody(input),
    idempotencyKey: input.idempotencyKey,
  });
  const redirectUrl = input.environment === "test" ? (result.sandbox_init_point ?? result.init_point) : result.init_point;
  if (!result.id || !redirectUrl) throw new MercadoPagoError(502, "Mercado Pago returned no checkout URL");
  return { id: result.id, redirectUrl };
}

/**
 * Newest payment created by this attempt: searches by external_reference (order id) and keeps only results whose
 * metadata.attempt_id matches, so a payment from an earlier attempt of the same order is never applied.
 */
export async function findMpPaymentByReference(accessToken: string, orderId: string, attemptId: string): Promise<MpPayment | null> {
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) throw new MercadoPagoError(400, "Invalid order id");
  if (isMockGateway()) {
    const n = mockPreferences.findIndex((p) => p.attemptId === attemptId) + 1;
    return n ? mockPayment(n) : null;
  }
  const res = await mp<{ results?: MpPayment[] }>(
    accessToken,
    `/v1/payments/search?external_reference=${orderId}&sort=date_created&criteria=desc&limit=20`
  );
  return (res.results ?? []).find((p) => String(p.metadata?.attempt_id ?? "") === attemptId) ?? null;
}

export type MpMethod = { id: string; name: string; type: string };

/** Credential check for the admin: GET /users/me (token valid) + GET /v1/payment_methods (cached by the caller). */
export async function checkMpAccount(accessToken: string): Promise<{ methods: MpMethod[] }> {
  await mp<{ id?: number }>(accessToken, "/users/me");
  const list = await mp<Array<{ id?: string; name?: string; payment_type_id?: string; status?: string }>>(
    accessToken,
    "/v1/payment_methods"
  );
  const methods = (Array.isArray(list) ? list : [])
    .filter((m) => m.id && (m.status ?? "active") === "active")
    .map((m) => ({ id: String(m.id), name: String(m.name ?? m.id), type: String(m.payment_type_id ?? "") }));
  return { methods };
}
