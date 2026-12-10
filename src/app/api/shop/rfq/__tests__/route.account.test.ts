import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const addQuote = vi.fn();
const nextRef = vi.fn(async () => "OBOYA-BR-7");
vi.mock("@/lib/cms/server/forms.server", () => ({
  addQuoteSubmissionWithReference: addQuote,
  nextQuoteReference: nextRef,
}));
const scheduleCrmForward = vi.fn();
vi.mock("@/lib/crm/forward.server", () => ({ scheduleCrmForward }));
vi.mock("@/lib/cms/server/products.server", () => ({
  readProducts: async () => [
    {
      id: "p1", sku: "p1", status: "published", name: { en: "P1" }, images: [], prices: { USD: 10 }, moq: 1,
      unlimitedStock: false, stockQuantity: 100, enabledCountries: { BR: true }, availability: { BR: true },
    },
  ],
}));
vi.mock("@/lib/cms/server/marketplace-config.server", () => ({
  readMarketplaceShopConfig: async () => ({ rfq: { enabled: true, requireAccount: true } }),
  readMarketplaceCurrencies: async () => ({
    currencies: ["USD"],
    countries: [{ code: "BR", name: "Brazil", currencies: ["USD"], defaultCurrency: "USD", active: true }],
  }),
}));
vi.mock("@/lib/map-locations.server", () => ({ readMapLocations: async () => ({ locations: [] }) }));
vi.mock("@/lib/security/rate-limit", () => ({ assertFormRateLimit: async () => ({ ok: true }) }));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));

const rpc = vi.fn();
vi.mock("@/lib/supabase/admin", () => ({ isServiceRoleConfigured: () => true, createServiceClient: () => ({ rpc }) }));

type Auth = { ok: true; user: { id: string; email: string }; profile: Record<string, unknown> } | { ok: false; status: number; error: string };
let auth: Auth;
vi.mock("@/lib/account/dal.server", () => ({ requireCustomerApi: async () => auth }));

let snapshot: { company: unknown; addresses: unknown[]; completeness: { complete: boolean; missing: string[] } };
vi.mock("@/lib/account/checkout.server", () => ({
  loadCheckoutSnapshot: async () => snapshot,
  pickAddress: () => ({ line1: "Rua 1" }),
}));
const enqueue = vi.fn(async () => ({ ok: true, queued: true }));
vi.mock("@/lib/email/enqueue.server", () => ({ enqueueEmail: enqueue }));
const verifyTurnstile = vi.fn(async () => true);
vi.mock("@/lib/security/turnstile.server", () => ({ verifyTurnstile }));

function post(body: Record<string, unknown>, headers: Record<string, string> = { origin: "http://localhost", host: "localhost" }) {
  return import("../route").then(({ POST }) =>
    POST(new Request("http://localhost/api/shop/rfq", { method: "POST", headers, body: JSON.stringify(body) }))
  );
}
const base = {
  countryCode: "BR", currency: "USD", privacyAccepted: true, items: [{ productId: "p1", quantity: 2 }],
  company: "Evil Inc", contactName: "Evil", email: "evil@x.co", phone: "999",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("CUSTOMER_NOTIFY_STAFF_EMAIL", "sales@oboya.test");
  auth = { ok: true, user: { id: "u1", email: "ana@acme.co" }, profile: { fullName: "Ana", phoneE164: "+5511999990000", locale: "pt-BR" } };
  snapshot = { company: { id: "c1", legalName: "Acme Ltda", countryCode: "BR", defaultCurrency: null }, addresses: [], completeness: { complete: true, missing: [] } };
  rpc.mockResolvedValue({ data: { order_id: "o1", submission_id: "s1", reference: "OBOYA-BR-7" }, error: null });
});

describe("POST /api/shop/rfq with requireAccount on", () => {
  it("rejects anonymous callers", async () => {
    auth = { ok: false, status: 401, error: "auth_required" };
    expect((await post(base)).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects cross-origin posts", async () => {
    expect((await post(base, { origin: "http://evil.test", host: "localhost" })).status).toBe(403);
  });

  it("never asks a signed-in account request for a captcha", async () => {
    verifyTurnstile.mockResolvedValue(false);
    expect((await post(base)).status).toBe(200);
    expect(verifyTurnstile).not.toHaveBeenCalled();
    verifyTurnstile.mockResolvedValue(true);
  });

  it("blocks incomplete profiles", async () => {
    snapshot.completeness = { complete: false, missing: ["phone"] };
    const res = await post(base);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "profile_incomplete", missing: ["phone"] });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("creates the order from the profile, ignoring client identity, and queues emails", async () => {
    const res = await post(base);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ referenceId: "OBOYA-BR-7", orderId: "o1" });
    expect(addQuote).not.toHaveBeenCalled();
    const p = rpc.mock.calls[0][1].p;
    expect(p).toMatchObject({
      user_id: "u1", company_id: "c1", reference: "OBOYA-BR-7",
      contact: { name: "Ana", email: "ana@acme.co", phone: "+5511999990000" },
    });
    expect(p.submission_data).toMatchObject({ company: "Acme Ltda", email: "ana@acme.co", total: 20 });
    expect(p.items[0]).toMatchObject({ sku: "p1", quantity: 2, unit_price: 10 });
    expect(scheduleCrmForward).toHaveBeenCalledWith(expect.objectContaining({ id: "s1", type: "quote" }));
    expect(enqueue).toHaveBeenCalledTimes(2);
    expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({ to: "ana@acme.co", template: "rfqReceived", locale: "pt-BR" }));
    expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({ to: "sales@oboya.test", template: "staff_rfq_received", dedupeKey: "rfqStaff:o1" }));
  });

  it("takes the market from the company, not from the payload", async () => {
    const res = await post({ ...base, countryCode: "US", country: "United States" });
    expect(res.status).toBe(200);
    expect(rpc.mock.calls[0][1].p.submission_data).toMatchObject({ countryCode: "BR" });
  });

  it("maps RPC refusals to 403", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "42501", message: "forbidden" } });
    const a = await post(base);
    expect(a.status).toBe(403);
    expect(await a.json()).toEqual({ error: "forbidden" });
    rpc.mockResolvedValueOnce({ data: null, error: { code: "P0001", message: "company_not_active" } });
    const b = await post(base);
    expect(b.status).toBe(403);
    expect(await b.json()).toEqual({ error: "company_blocked" });
  });

  it("retries on a reference collision", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "duplicate key value violates unique constraint" } });
    expect((await post(base)).status).toBe(200);
    expect(rpc).toHaveBeenCalledTimes(2);
  });
});

describe("POST /api/shop/rfq with requireAccount explicitly off", () => {
  it("keeps the anonymous flow: no session lookup, no order RPC", async () => {
    vi.resetModules();
    const cfg = await import("@/lib/cms/server/marketplace-config.server");
    vi.spyOn(cfg, "readMarketplaceShopConfig").mockResolvedValue({ rfq: { enabled: true, requireAccount: false } } as never);
    addQuote.mockResolvedValue({ referenceId: "OBOYA-BR-1", entry: { id: "s9", type: "quote", data: {}, createdAt: "x" } });
    auth = { ok: false, status: 401, error: "auth_required" };
    const res = await post({ ...base, company: "Anon Co", contactName: "Anon", email: "anon@x.co", phone: "999" });
    expect(res.status).toBe(200);
    expect(addQuote).toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });
});
