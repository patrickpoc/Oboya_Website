import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const h = vi.hoisted(() => ({ rpc: vi.fn(), update: vi.fn(), from: vi.fn(), audit: vi.fn(), fetch: vi.fn() }));

vi.mock("@/lib/supabase/admin", () => ({ createServiceClient: () => ({ rpc: h.rpc, from: h.from }) }));
vi.mock("@/lib/cms/server/audit-logs.server", () => ({ addAuditLogDurable: h.audit }));
vi.mock("@/lib/cms/payments/gateways.server", () => ({
  GatewayError: class GatewayError extends Error { constructor(public readonly status: number, message: string) { super(message); } },
}));
vi.mock("@/lib/shop/payments/accounts.server", () => ({ getAccountCredentials: () => ({ accessToken: "tok" }), mapAccountRow: () => ({ secretRef: "X" }) }));
vi.mock("@/lib/shop/payments/apply-event.server", () => ({ applyPaymentEvent: vi.fn() }));
vi.mock("@/lib/shop/payments/mercadopago.server", () => ({ findMpPaymentByReference: vi.fn(async () => null), getMpPayment: vi.fn(async () => null) }));
vi.mock("@/lib/shop/payments/mercadopago-map", () => ({ checkPaymentMatchesAttempt: vi.fn(), toApplyEventPayload: vi.fn() }));

import { fetchAllRows, refundPayment, resendOutbox } from "../payments.server";

const ID = "11111111-1111-4111-8111-111111111111";
const REQ = "22222222-2222-4222-8222-222222222222";
const ORDER = "33333333-3333-4333-8333-333333333333";
const actor = { id: "u1", name: "Ana" };
const input = { attemptId: ID, requestId: REQ, amount: 100, reason: null };

/** Chainable, awaitable query stub: every method returns itself, `then` resolves to `result`. */
const chain = (result: unknown, calls: string[] = []) => {
  const proxy: unknown = new Proxy({}, {
    get: (_t, prop: string) => {
      if (prop === "then") return (resolve: (v: unknown) => void) => resolve(result);
      return (...args: unknown[]) => { calls.push(`${prop}:${JSON.stringify(args)}`); return proxy; };
    },
  });
  return proxy;
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", h.fetch);
  h.update.mockReturnValue({ error: null });
  h.from.mockImplementation((table: string) => {
    if (table === "customer_orders") return chain({ data: { id: ORDER, reference: "PO-1" }, error: null });
    if (table === "payment_attempts") return chain({ data: { id: ID, order_id: ORDER, account_id: "a", gateway: "mercadopago", provider_payment_id: "99", currency: "BRL", amount: 300 }, error: null });
    if (table === "payment_gateway_accounts") return chain({ data: { id: "a" }, error: null });
    if (table === "payment_refunds") return { update: (fields: unknown) => ({ eq: async () => { h.update(fields); return h.update.mock.results.at(-1)?.value; } }) };
    return chain({ data: null, error: null });
  });
});

describe("refundPayment", () => {
  it("reserves through the RPC, uses the row id as MP idempotency key and settles the row", async () => {
    h.rpc.mockResolvedValue({ data: { id: REQ, amount: 100, status: "pending", full: false, duplicate: false }, error: null });
    h.fetch.mockResolvedValue({ ok: true, json: async () => ({ id: 555, status: "approved" }) });
    await expect(refundPayment(ORDER, input, actor)).resolves.toEqual({ amount: 100 });
    expect(h.rpc).toHaveBeenCalledWith("payment_refund_reserve", expect.objectContaining({ p_attempt_id: ID, p_request_id: REQ, p_amount: 100 }));
    expect(h.fetch.mock.calls[0][1].headers["X-Idempotency-Key"]).toBe(`refund:${REQ}`);
    expect(h.fetch.mock.calls[0][1].body).toBe(JSON.stringify({ amount: 100 }));
    expect(h.update).toHaveBeenCalledWith(expect.objectContaining({ status: "approved", provider_refund_id: "555" }));
  });

  it("maps reservation errors and never calls the gateway", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { message: "amount_exceeds_remaining" } });
    await expect(refundPayment(ORDER, input, actor)).rejects.toMatchObject({ status: 422, message: "amount_exceeds_remaining" });
    h.rpc.mockResolvedValue({ data: null, error: { message: "not_refundable" } });
    await expect(refundPayment(ORDER, input, actor)).rejects.toMatchObject({ status: 409 });
    h.rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    await expect(refundPayment(ORDER, input, actor)).rejects.toThrow("refund reserve");
    expect(h.fetch).not.toHaveBeenCalled();
  });

  it("a repeated request that already succeeded does not hit the gateway again", async () => {
    h.rpc.mockResolvedValue({ data: { id: REQ, amount: 100, status: "approved", full: false, duplicate: true }, error: null });
    await expect(refundPayment(ORDER, input, actor)).resolves.toEqual({ amount: 100 });
    expect(h.fetch).not.toHaveBeenCalled();
  });

  it("frees the reservation on a gateway rejection but keeps it pending on an unknown outcome", async () => {
    h.rpc.mockResolvedValue({ data: { id: REQ, amount: 100, status: "pending", full: false, duplicate: false }, error: null });
    h.fetch.mockResolvedValue({ ok: false, status: 400, json: async () => ({}) });
    await expect(refundPayment(ORDER, input, actor)).rejects.toMatchObject({ message: "gateway_rejected" });
    expect(h.update).toHaveBeenCalledWith(expect.objectContaining({ status: "failed" }));
    h.update.mockClear();
    h.fetch.mockResolvedValue({ ok: false, status: 503, json: async () => ({}) });
    await expect(refundPayment(ORDER, input, actor)).rejects.toMatchObject({ message: "gateway_unavailable" });
    expect(h.update).not.toHaveBeenCalled();
  });

  it("surfaces a failed settle instead of swallowing it", async () => {
    h.rpc.mockResolvedValue({ data: { id: REQ, amount: 100, status: "pending", full: false, duplicate: false }, error: null });
    h.fetch.mockResolvedValue({ ok: true, json: async () => ({ id: 1, status: "approved" }) });
    h.update.mockReturnValue({ error: { message: "db down" } });
    await expect(refundPayment(ORDER, input, actor)).rejects.toMatchObject({ message: "refund_record_failed" });
  });
});

describe("fetchAllRows", () => {
  it("keeps paging past the 1000 row cap", async () => {
    const page = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i }));
    const build = vi.fn(async (from: number, _to: number) => ({ data: from === 0 ? page(1000) : from === 1000 ? page(1000) : page(5), error: null }));
    const rows = await fetchAllRows(build);
    expect(rows).toHaveLength(2005);
    expect(build.mock.calls.map((c) => [c[0], c[1]])).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });
  it("throws on a query error", async () => {
    await expect(fetchAllRows(async () => ({ data: null, error: { message: "x" } }))).rejects.toThrow("x");
  });
});

describe("resendOutbox", () => {
  it("only re-queues failed / dead deliveries", async () => {
    const calls: string[] = [];
    h.from.mockImplementation((table: string) =>
      table === "customer_orders" ? chain({ data: { id: ORDER, reference: "PO-1" }, error: null }) : chain({ data: [], error: null }, calls));
    await expect(resendOutbox(ORDER, ID, actor)).rejects.toMatchObject({ status: 409, message: "not_resendable" });
    expect(calls).toContain(`in:${JSON.stringify(["status", ["failed", "dead"]])}`);
  });
});
