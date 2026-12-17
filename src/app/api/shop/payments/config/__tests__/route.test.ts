import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ enabled: true, base: "https://x.test" as string | null }));
vi.mock("@/lib/shop/payments/accounts.server", () => ({
  isPaymentsEnabled: () => h.enabled,
  listPaymentAccounts: async () => [],
  toPublicGateways: () => [{ country: "BR", currency: "BRL", testMode: false }],
}));
vi.mock("@/lib/shop/payments/base-url", () => ({ paymentsBaseUrl: () => h.base }));
vi.mock("@/lib/supabase/admin", () => ({ isServiceRoleConfigured: () => true }));

import { GET } from "../route";

beforeEach(() => {
  h.enabled = true;
  h.base = "https://x.test";
});

describe("GET /api/shop/payments/config", () => {
  it("lists gateways when payments and a base url are configured", async () => {
    expect((await (await GET(new Request("http://x"))).json()).enabled).toBe(true);
  });

  it("is off when the public base url is missing", async () => {
    h.base = null;
    expect(await (await GET(new Request("http://x"))).json()).toEqual({ enabled: false, gateways: [] });
  });
});
