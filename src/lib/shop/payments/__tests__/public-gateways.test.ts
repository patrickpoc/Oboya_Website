import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createServiceClient: vi.fn() }));
import { toPublicGateways } from "../accounts.server";
import type { PaymentAccount } from "../types";

const account = (over: Partial<PaymentAccount> = {}): PaymentAccount => ({
  id: "a1", slug: "s", gateway: "mercadopago", countryCode: "BR", currency: "BRL", legalEntityName: "X",
  isDefault: true, isMixedCartAccount: false, enabled: true, environment: "live", secretRef: "r",
  statementDescriptor: "OBOYA", settings: {}, configured: true, ...over,
});

describe("toPublicGateways testMode", () => {
  it("flags test accounts and exposes only country/currency/testMode", () => {
    expect(toPublicGateways([account({ environment: "test" })])).toEqual([{ country: "BR", currency: "BRL", testMode: true }]);
    expect(toPublicGateways([account()])).toEqual([{ country: "BR", currency: "BRL", testMode: false }]);
  });
});
