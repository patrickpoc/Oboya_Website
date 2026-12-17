import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createServiceClient: () => ({}) }));

import { canExpireLocally } from "../reconcile.server";

const NOW = Date.parse("2026-01-10T12:00:00Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const MIN = 60_000;
const H = 60 * MIN;

describe("canExpireLocally", () => {
  it("expires an attempt without provider payment once 30 min overdue", () => {
    expect(canExpireLocally({ provider_payment_id: null, expires_at: ago(31 * MIN) }, NOW)).toBe(true);
    expect(canExpireLocally({ provider_payment_id: null, expires_at: ago(10 * MIN) }, NOW)).toBe(false);
  });

  it("keeps attempts with a provider payment id until 24h overdue", () => {
    expect(canExpireLocally({ provider_payment_id: "123", expires_at: ago(5 * H) }, NOW)).toBe(false);
    expect(canExpireLocally({ provider_payment_id: "123", expires_at: ago(25 * H) }, NOW)).toBe(true);
  });

  it("never expires without a valid expires_at", () => {
    expect(canExpireLocally({ provider_payment_id: null, expires_at: null }, NOW)).toBe(false);
    expect(canExpireLocally({ provider_payment_id: null, expires_at: "nope" }, NOW)).toBe(false);
  });
});

describe("reconcilePayments local expiry", () => {
  it("does not expire locally when the gateway answered but apply failed", async () => {
    vi.resetModules();
    const apply = vi.fn().mockRejectedValue(new Error("db down"));
    const attempt = { id: "a1", order_id: "o1", account_id: "acc", gateway: "mercadopago", status: "pending", amount: 10, currency: "BRL", provider_payment_id: null, expires_at: new Date(Date.now() - 48 * 3600_000).toISOString() };
    const chain = (data: unknown) => {
      const c: Record<string, unknown> = {};
      for (const k of ["select", "in", "lt", "order", "eq", "or"]) c[k] = () => c;
      c.limit = async () => ({ data });
      c.maybeSingle = async () => ({ data: { id: "acc" } });
      return Object.assign(c, { then: (r: (v: unknown) => void) => r({ data }) });
    };
    vi.doMock("@/lib/supabase/admin", () => ({ createServiceClient: () => ({ from: (t: string) => (t === "payment_attempts" ? chain([attempt]) : chain({ id: "acc" })) }) }));
    vi.doMock("../accounts.server", () => ({ getAccountCredentials: () => ({ accessToken: "t" }), mapAccountRow: () => ({ secretRef: "x" }) }));
    vi.doMock("../apply-event.server", () => ({ applyPaymentEvent: apply }));
    vi.doMock("../mercadopago.server", () => ({ getMpPayment: vi.fn(), findMpPaymentByReference: async () => ({ id: 1, status: "approved" }) }));
    vi.doMock("../mercadopago-map", () => ({ checkPaymentMatchesAttempt: () => null, toApplyEventPayload: () => ({ attempt_id: "a1", status: "approved" }) }));
    const { reconcilePayments } = await import("../reconcile.server");
    const totals = await reconcilePayments();
    expect(apply).toHaveBeenCalled();
    expect(apply).not.toHaveBeenCalledWith({ attempt_id: "a1", status: "expired" });
    expect(totals.expired).toBe(0);
    expect(totals.errors).toBeGreaterThan(0);
  });
});
