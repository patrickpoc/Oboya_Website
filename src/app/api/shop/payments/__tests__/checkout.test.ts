import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const h = vi.hoisted(() => ({
  enabled: true,
  rpc: vi.fn(),
  createPref: vi.fn(),
  apply: vi.fn(async () => ({ applied: true, status: "cancelled" })),
  lines: [] as Array<Record<string, unknown>>,
  auth: null as unknown,
  mark: { data: [{ id: "att1" }], error: null } as { data: unknown; error: unknown },
}));

const account = {
  id: "a1", slug: "mp-br-recycling", gateway: "mercadopago", countryCode: "BR", currency: "BRL", legalEntityName: "Recycling",
  isDefault: true, isMixedCartAccount: true, enabled: true, environment: "live" as "live" | "test", secretRef: "MP_BR_RECYCLING",
  statementDescriptor: "OBOYA", settings: {}, configured: true,
};
vi.mock("@/lib/shop/payments/accounts.server", async () => {
  const real = await vi.importActual<typeof import("@/lib/shop/payments/accounts.server")>("@/lib/shop/payments/accounts.server");
  return {
    isPaymentsEnabled: () => h.enabled,
    listPaymentAccounts: async () => [account],
    listSkuRoutes: async () => [],
    getAccountCredentials: () => ({ accessToken: "tok", webhookSecret: "w" }),
    toPublicGateways: real.toPublicGateways,
  };
});
vi.mock("@/lib/shop/payments/apply-event.server", () => ({ applyPaymentEvent: h.apply }));
vi.mock("@/lib/shop/payments/mercadopago.server", () => ({ createMpPreference: h.createPref }));
vi.mock("@/lib/shop/checkout/validate-lines.server", () => ({
  validateLines: async () => ({ ok: true, lines: h.lines }),
}));
vi.mock("@/lib/cms/server/marketplace-config.server", () => ({
  readMarketplaceCurrencies: async () => ({
    currencies: ["BRL"],
    countries: [{ code: "BR", name: "Brazil", currencies: ["BRL"], defaultCurrency: "BRL" }],
  }),
}));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/admin", () => ({
  isServiceRoleConfigured: () => true,
  createServiceClient: () => ({
    rpc: h.rpc,
    from: () => {
      const c: Record<string, unknown> = {};
      c.select = () => c;
      c.eq = () => c;
      c.gte = async () => ({ count: 0 });
      c.update = () => c;
      c.then = (resolve: (v: unknown) => void) => resolve(h.mark);
      return c;
    },
  }),
}));
vi.mock("@/lib/account/dal.server", () => ({ requireCustomerApi: async () => h.auth }));
vi.mock("@/lib/account/checkout.server", () => ({
  loadCheckoutSnapshot: async () => ({
    company: { id: "c1", legalName: "Acme", countryCode: "BR", taxId: "12.345.678/0001-90", taxIdType: "cnpj" },
    addresses: [],
    completeness: { complete: true, missing: [] },
  }),
  pickAddress: () => ({}),
}));

const post = async (body: Record<string, unknown>, headers: Record<string, string> = { origin: "http://localhost", host: "localhost" }) => {
  const { POST } = await import("../checkout/route");
  return POST(new Request("http://localhost/api/shop/payments/checkout", { method: "POST", headers, body: JSON.stringify(body) }));
};
const body = { items: [{ productId: "p1", quantity: 2, unitPrice: 0.01 }], currency: "BRL" };
const line = { productId: "p1", variantId: null, sku: "p1", name: "P1", quantity: 2, sample: false, saleMode: "stock", unitPrice: 50, lineTotal: 100 };

beforeEach(() => {
  vi.clearAllMocks();
  account.environment = "live";
  vi.stubEnv("APP_BASE_URL", "https://shop.test");
  h.enabled = true;
  h.mark = { data: [{ id: "att1" }], error: null };
  h.lines = [line];
  h.auth = { ok: true, user: { id: "u1", email: "ana@acme.co" }, profile: { fullName: "Ana", phoneE164: "+551199", locale: "pt-BR" } };
  h.rpc.mockResolvedValue({ data: { reused: false, order_id: "o1", attempt_id: "att1", reference: "PAY-BR-1", idempotency_key: "o1:1" }, error: null });
  h.createPref.mockResolvedValue({ id: "pref1", redirectUrl: "https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=1" });
});

describe("POST /api/shop/payments/checkout", () => {
  it("is off when PAYMENTS_ENABLED is not true", async () => {
    h.enabled = false;
    expect((await post(body)).status).toBe(404);
    expect(h.rpc).not.toHaveBeenCalled();
  });
  it("rejects cross-origin and anonymous callers", async () => {
    expect((await post(body, { origin: "http://evil.test", host: "localhost" })).status).toBe(403);
    h.auth = { ok: false, status: 401, error: "auth_required" };
    expect((await post(body)).status).toBe(401);
  });
  it("409 quote_in_cart for a quote line, and dryRun reports it", async () => {
    h.lines = [{ ...line, saleMode: "quote", unitPrice: null }];
    const res = await post(body);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ reason: "quote_in_cart" });
    const dry = await post({ ...body, dryRun: true });
    expect(await dry.json()).toEqual({ eligible: false, reason: "quote_in_cart" });
    expect(h.rpc).not.toHaveBeenCalled();
  });
  it("rejects a non-BRL currency for a BR company", async () => {
    expect((await post({ ...body, currency: "USD" })).status).toBe(400);
  });
  it("creates the attempt from server prices and calls MP with the idempotency key", async () => {
    const res = await post(body);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ attemptId: "att1", redirectUrl: "https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=1" });
    const rpcArg = h.rpc.mock.calls[0][1].p;
    expect(rpcArg.items[0].unit_price).toBe(50); // client sent 0.01
    expect(rpcArg.amount).toBe(100);
    expect(h.createPref).toHaveBeenCalledWith(expect.objectContaining({ idempotencyKey: "o1:1", orderId: "o1", currency: "BRL" }));
  });
  it("test payee: 409 without confirmTest (no attempt), proceeds with it", async () => {
    account.environment = "test";
    const res = await post(body);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "test_confirmation_required" });
    expect(h.rpc).not.toHaveBeenCalled();
    expect((await post({ ...body, confirmTest: true })).status).toBe(200);
    expect(h.rpc).toHaveBeenCalledTimes(1);
  });
  it("releases the reservation when the gateway fails", async () => {
    h.createPref.mockRejectedValue(new Error("down"));
    const res = await post(body);
    expect(res.status).toBe(502);
    expect(h.apply).toHaveBeenCalledWith({ attempt_id: "att1", status: "cancelled" }, { notify: false });
  });
  it("fails closed when the redirected update errors or matches nothing", async () => {
    h.mark = { data: null, error: { message: "db" } };
    expect((await post(body)).status).toBe(502);
    expect(h.apply).toHaveBeenCalledWith({ attempt_id: "att1", status: "cancelled" }, { notify: false });
    h.mark = { data: [], error: null };
    expect((await post(body)).status).toBe(502);
  });
  it("never returns a redirect URL outside Mercado Pago", async () => {
    h.createPref.mockResolvedValue({ id: "pref1", redirectUrl: "https://evil.test/pay" });
    expect((await post(body)).status).toBe(502);
  });
  it("forwards a valid Idempotency-Key, rejects a malformed one, and 409s a replay still in flight", async () => {
    const headers = { origin: "http://localhost", host: "localhost", "idempotency-key": "6f1c2f0e-aaaa-4bbb-8ccc-123456789abc" };
    await post(body, headers);
    expect(h.rpc.mock.calls[0][1].p.client_key).toBe("6f1c2f0e-aaaa-4bbb-8ccc-123456789abc");
    expect((await post(body, { ...headers, "idempotency-key": "x y" })).status).toBe(400);
    h.rpc.mockResolvedValue({ data: { reused: true, order_id: "o1", attempt_id: "att1", reference: "PAY-BR-1" }, error: null });
    expect((await post(body, headers)).status).toBe(409);
  });
  it("409 already_paid when the dedupe key hits an approved attempt", async () => {
    h.rpc.mockResolvedValue({ data: { already_paid: true, order_id: "o1", attempt_id: "att1" }, error: null });
    const res = await post(body, { origin: "http://localhost", host: "localhost", "idempotency-key": "6f1c2f0e-aaaa-4bbb-8ccc-123456789abc" });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("already_paid");
  });
  it("maps the open-attempt cap to 429", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { message: "too_many_open_attempts", code: "P0001" } });
    const res = await post(body);
    expect(res.status).toBe(429);
    expect((await res.json()).error).toBe("too_many_open_attempts");
  });
  it("maps insufficient stock to 409", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { message: "insufficient_stock", code: "P0001" } });
    const res = await post(body);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "insufficient_stock" });
  });
});
