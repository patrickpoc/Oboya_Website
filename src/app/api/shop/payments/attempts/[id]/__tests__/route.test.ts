import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ enabled: true, auth: { ok: true } as Record<string, unknown>, attempt: null as Record<string, unknown> | null }));
vi.mock("@/lib/shop/payments/accounts.server", () => ({ isPaymentsEnabled: () => h.enabled }));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/account/dal.server", () => ({ requireCustomerApi: async () => h.auth }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (table: string) => {
      const c: Record<string, unknown> = {};
      c.select = () => c;
      c.eq = () => c;
      c.maybeSingle = async () => ({ data: table === "payment_attempts" ? h.attempt : { reference: "R-1", status: "awaiting_payment", payment_status: "pending" } });
      return c;
    },
  }),
}));

import { GET } from "../route";

const ID = "11111111-1111-4111-8111-111111111111";
const call = (id = ID) => GET(new Request("http://x"), { params: Promise.resolve({ id }) });

beforeEach(() => {
  h.enabled = true;
  h.auth = { ok: true };
  h.attempt = { id: ID, order_id: "o1", status: "redirected", amount: 10, currency: "BRL", redirect_url: "https://www.mercadopago.com.br/x" };
});

describe("GET /api/shop/payments/attempts/[id]", () => {
  it("stays readable when new payments are switched off", async () => {
    h.enabled = false;
    expect((await call()).status).toBe(200);
  });

  it("404s when the id is malformed or RLS hides the attempt", async () => {
    expect((await call("not-a-uuid")).status).toBe(404);
    h.attempt = null;
    expect((await call()).status).toBe(404);
  });

  it("requires a signed-in customer", async () => {
    h.auth = { ok: false, status: 401, error: "Unauthorized" };
    expect((await call()).status).toBe(401);
  });

  it("exposes the redirect only while the attempt is live", async () => {
    expect((await (await call()).json()).redirectUrl).toBe("https://www.mercadopago.com.br/x");
    h.attempt = { ...h.attempt!, status: "expired" };
    expect((await (await call()).json()).redirectUrl).toBeNull();
  });
});
