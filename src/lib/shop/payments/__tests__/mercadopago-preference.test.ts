import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const base = {
  accessToken: "t", idempotencyKey: "k", attemptId: "att", orderId: "o", accountSlug: "mp", lines: [], currency: "BRL",
  payer: { email: "a@b.c" }, statementDescriptor: "", baseUrl: "https://x.test", locale: "en",
  now: new Date("2026-12-17T00:00:00Z"),
};

describe("buildPreferenceBody offline expiry", () => {
  it("uses the Pix window when boleto is excluded", async () => {
    const { buildPreferenceBody } = await import("../mercadopago.server");
    const body = buildPreferenceBody({ ...base, settings: { excluded_payment_types: ["ticket"], pix_expiration_minutes: 30, boleto_expiration_days: 3 } });
    expect(body.date_of_expiration).toBe("2026-12-17T00:30:00.000+00:00");
  });
  it("keeps the boleto window when boleto is enabled", async () => {
    const { buildPreferenceBody } = await import("../mercadopago.server");
    const body = buildPreferenceBody({ ...base, settings: { pix_expiration_minutes: 30, boleto_expiration_days: 3 } });
    expect(body.date_of_expiration).toBe("2026-12-20T00:00:00.000+00:00");
  });
});

describe("buildPreferenceBody sandbox", () => {
  const payer = { email: "real@buyer.test", name: "Ana", identification: { type: "CPF" as const, number: "12345678909" } };
  it("omits payer e-mail and identification for test accounts", async () => {
    const { buildPreferenceBody } = await import("../mercadopago.server");
    expect(buildPreferenceBody({ ...base, payer, settings: {}, environment: "test" }).payer).toEqual({ name: "Ana" });
  });
  it("keeps payer data for live accounts", async () => {
    const { buildPreferenceBody } = await import("../mercadopago.server");
    expect(buildPreferenceBody({ ...base, payer, settings: {}, environment: "live" }).payer).toEqual(payer);
  });
});

describe("createMpPreference sandbox url", () => {
  it("returns sandbox_init_point for test accounts and init_point for live", async () => {
    const { createMpPreference } = await import("../mercadopago.server");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "p1", init_point: "https://live.test/i", sandbox_init_point: "https://sandbox.test/i" })));
    vi.stubGlobal("fetch", fetchMock);
    expect((await createMpPreference({ ...base, settings: {}, environment: "test" })).redirectUrl).toBe("https://sandbox.test/i");
    expect((await createMpPreference({ ...base, settings: {}, environment: "live" })).redirectUrl).toBe("https://live.test/i");
    vi.unstubAllGlobals();
  });
});
