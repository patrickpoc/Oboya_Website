import { beforeEach, describe, expect, it, vi } from "vitest";
import { signMercadoPagoManifest } from "@/lib/shop/payments/mercadopago-signature";

vi.mock("server-only", () => ({}));

const h = vi.hoisted(() => ({
  enabled: true,
  record: vi.fn(),
  finish: vi.fn(async () => undefined),
  apply: vi.fn(),
  getPayment: vi.fn(),
  attempt: null as Record<string, unknown> | null,
  updates: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/lib/shop/payments/accounts.server", () => ({
  isPaymentsEnabled: () => h.enabled,
  getPaymentAccountBySlug: async (slug: string) => (slug === "mp-br-recycling" ? { id: "acc1", slug, gateway: "mercadopago", secretRef: "MP_BR_RECYCLING" } : null),
  getAccountCredentials: () => ({ accessToken: "tok", webhookSecret: "whsec" }),
}));
vi.mock("@/lib/shop/payments/webhook-dedupe.server", () => ({
  recordWebhookEvent: h.record,
  finishWebhookEvent: h.finish,
}));
vi.mock("@/lib/shop/payments/apply-event.server", () => ({ applyPaymentEvent: h.apply }));
vi.mock("@/lib/shop/payments/mercadopago.server", () => ({ getMpPayment: h.getPayment, getMpChargebackPaymentIds: vi.fn(async () => []) }));
vi.mock("@/lib/supabase/admin", () => {
  const chain = () => {
    const c: Record<string, unknown> = {};
    c.select = () => c;
    c.eq = () => c;
    c.update = (v: Record<string, unknown>) => { h.updates.push(v); return c; };
    c.maybeSingle = async () => ({ data: h.attempt });
    c.then = (resolve: (v: unknown) => void) => resolve({ data: null });
    return c;
  };
  return { createServiceClient: () => ({ from: chain }) };
});

const ATT = "11111111-1111-4111-8111-111111111111";
const call = async (opts: { sig?: boolean; dataId?: string; ts?: string } = {}) => {
  const { POST } = await import("../webhooks/mercadopago/[slug]/route");
  const dataId = opts.dataId ?? "777";
  const ts = opts.ts ?? String(Date.now());
  const sig = opts.sig === false ? "ts=1,v1=" + "0".repeat(64) : signMercadoPagoManifest("whsec", dataId, "req-1", ts);
  return POST(
    new Request(`http://localhost/api/shop/payments/webhooks/mercadopago/mp-br-recycling?data.id=${dataId}&type=payment`, {
      method: "POST",
      headers: { "x-signature": sig, "x-request-id": "req-1" },
      body: JSON.stringify({ type: "payment", action: "payment.updated", data: { id: dataId } }),
    }),
    { params: Promise.resolve({ slug: "mp-br-recycling" }) }
  );
};

beforeEach(() => {
  vi.clearAllMocks();
  h.enabled = true;
  h.updates = [];
  h.record.mockResolvedValue({ id: "ev1", duplicate: false });
  h.apply.mockResolvedValue({ applied: true, status: "approved" });
  h.attempt = { id: ATT, order_id: "o1", account_id: "acc1", amount: "100.00", currency: "BRL", status: "redirected", provider_payment_id: null };
  h.getPayment.mockResolvedValue({
    id: 777, status: "approved", external_reference: "o1", transaction_amount: 100, currency_id: "BRL", metadata: { attempt_id: ATT },
  });
});

describe("POST mercadopago webhook", () => {
  it("rejects an invalid signature (400) without storing an event, and stamps the account", async () => {
    expect((await call({ sig: false })).status).toBe(400);
    expect(h.record).not.toHaveBeenCalled();
    expect(h.updates).toContainEqual(expect.objectContaining({ last_invalid_webhook_at: expect.any(String) }));
    expect(h.getPayment).not.toHaveBeenCalled();
  });

  it("rejects a stale ts", async () => {
    expect((await call({ ts: String(Date.now() - 10 * 60_000) })).status).toBe(400);
  });

  it("applies a valid approved payment after re-fetching it", async () => {
    expect((await call()).status).toBe(200);
    expect(h.getPayment).toHaveBeenCalledWith("tok", "777");
    expect(h.apply).toHaveBeenCalledWith(expect.objectContaining({ attempt_id: ATT, status: "approved" }));
    expect(h.finish).toHaveBeenCalledWith("ev1", null);
  });

  it("returns 200 for a duplicate without reprocessing", async () => {
    h.record.mockResolvedValue({ id: "ev1", duplicate: true });
    expect((await call()).status).toBe(200);
    expect(h.getPayment).not.toHaveBeenCalled();
    expect(h.apply).not.toHaveBeenCalled();
  });

  it("does not transition on an amount mismatch", async () => {
    h.getPayment.mockResolvedValue({ id: 777, status: "approved", external_reference: "o1", transaction_amount: 1, currency_id: "BRL", metadata: { attempt_id: ATT } });
    expect((await call()).status).toBe(200);
    expect(h.apply).not.toHaveBeenCalled();
    expect(h.finish).toHaveBeenCalledWith("ev1", "amount_mismatch");
  });

  it("does not let a second payment overwrite a settled attempt", async () => {
    h.attempt = { ...h.attempt!, status: "approved", provider_payment_id: "555" };
    await call();
    expect(h.apply).not.toHaveBeenCalled();
    expect(h.finish).toHaveBeenCalledWith("ev1", "other_payment");
  });

  it("still settles signed events when the kill switch is off", async () => {
    h.enabled = false;
    expect((await call()).status).toBe(200);
    expect(h.apply).toHaveBeenCalledWith(expect.objectContaining({ attempt_id: ATT, status: "approved" }));
  });

  it("answers 200 payment_not_found (no retry) when MP returns 404 for the payment", async () => {
    h.getPayment.mockRejectedValue(Object.assign(new Error("not found"), { status: 404 }));
    const res = await call();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ error: "payment_not_found" });
    expect(h.finish).toHaveBeenCalledWith("ev1", "payment_not_found");
  });

  it("answers 500 (retryable) when processing throws", async () => {
    h.getPayment.mockRejectedValue(new Error("boom"));
    expect((await call()).status).toBe(500);
    expect(h.finish).not.toHaveBeenCalled();
  });
});
