import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const addQuote = vi.fn();
const readProducts = vi.fn();
vi.mock("@/lib/cms/server/forms.server", () => ({
  addQuoteSubmissionWithReference: addQuote,
}));
const scheduleCrmForward = vi.fn();
vi.mock("@/lib/crm/forward.server", () => ({ scheduleCrmForward }));
vi.mock("@/lib/cms/server/products.server", () => ({ readProducts }));
const readCurrencies = vi.fn(async (opts?: { includeInactive?: boolean }) => {
  const { filterActiveCountries } = await import("@/lib/cms/marketplace-countries");
  const countries = [
    { code: "BR", name: "Brazil", currencies: ["USD"], defaultCurrency: "USD", active: true },
    { code: "AR", name: "Argentina", currencies: ["USD"], defaultCurrency: "USD", active: false },
  ];
  return {
    currencies: ["USD"],
    countries: opts?.includeInactive ? countries : filterActiveCountries(countries),
  };
});
vi.mock("@/lib/cms/server/marketplace-config.server", () => ({
  readMarketplaceShopConfig: async () => ({ rfq: { enabled: true } }),
  readMarketplaceCurrencies: (opts?: { includeInactive?: boolean }) => readCurrencies(opts),
}));
vi.mock("@/lib/map-locations.server", () => ({
  readMapLocations: async () => ({ locations: [] }),
}));
vi.mock("@/lib/security/rate-limit", () => ({ assertFormRateLimit: async () => ({ ok: true }) }));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => false }));
vi.mock("@/lib/supabase/admin", () => ({ isServiceRoleConfigured: () => false }));
const verifyTurnstile = vi.fn(async (..._a: unknown[]) => true);
vi.mock("@/lib/security/turnstile.server", () => ({ verifyTurnstile: (...a: unknown[]) => verifyTurnstile(...a) }));

function product(id: string, over: Record<string, unknown> = {}) {
  return {
    id,
    sku: id,
    status: "published",
    name: { en: id },
    images: [],
    prices: { USD: 10 },
    moq: 1,
    unlimitedStock: false,
    stockQuantity: 100,
    enabledCountries: { BR: true },
    availability: { BR: true },
    ...over,
  };
}

async function post(items: unknown[], extra: Record<string, unknown> = {}) {
  const { POST } = await import("../route");
  return POST(
    new Request("http://localhost/api/shop/rfq", {
      method: "POST",
      headers: { origin: "http://localhost" },
      body: JSON.stringify({
        company: "Acme",
        contactName: "Ana",
        email: "ana@example.com",
        phone: "123",
        countryCode: "BR",
        currency: "USD",
        privacyAccepted: true,
        message: "Hello",
        items,
        ...extra,
      }),
    })
  );
}

const saved = () =>
  addQuote.mock.calls[0][1] as { items: Array<Record<string, unknown>>; [key: string]: unknown };

const tomorrow = new Date(Date.now() + 48 * 3600 * 1000).toISOString().slice(0, 10);

beforeEach(() => {
  vi.clearAllMocks();
  addQuote.mockResolvedValue({ entry: { id: "s", type: "quote", data: {}, createdAt: "t" }, referenceId: "OBOYA-BR-1" });
  readProducts.mockResolvedValue([product("big", { moq: 100 })]);
});

describe("POST /api/shop/rfq delivery details", () => {
  it("stores delivery and appends it to the message", async () => {
    const res = await post([{ productId: "big", quantity: 100 }], {
      destinationCountry: "pt",
      destinationPort: " Port of Lisbon ",
      desiredDate: tomorrow,
      incoterm: "FOB",
    });
    expect(res.status).toBe(200);
    expect(saved().delivery).toEqual({
      destinationCountry: "PT",
      destinationPort: "Port of Lisbon",
      desiredDate: tomorrow,
      incoterm: "FOB",
    });
    expect(saved().message).toContain("Hello");
    expect(saved().message).toContain("Destination country: Portugal");
    expect(saved().message).toContain("Incoterm: FOB");
  });

  it("accepts all fields empty", async () => {
    const res = await post([{ productId: "big", quantity: 100 }], {
      destinationCountry: "", destinationPort: "", desiredDate: "", incoterm: "",
    });
    expect(res.status).toBe(200);
    expect(saved().message).toBe("— Customer message —\nHello");
  });

  it.each([
    { incoterm: "XYZ" },
    { destinationCountry: "ZZ" },
    { desiredDate: "2020-01-01" },
    { desiredDate: "not-a-date" },
    { desiredDate: "2099-02-31" },
    { destinationPort: "x".repeat(121) },
  ])("rejects invalid %j", async (extra) => {
    const res = await post([{ productId: "big", quantity: 100 }], extra);
    expect(res.status).toBe(400);
    expect(addQuote).not.toHaveBeenCalled();
  });
});

describe("POST /api/shop/rfq delivery hardening", () => {
  it("strips control characters and newlines from the port before storing", async () => {
    const res = await post([{ productId: "big", quantity: 100 }], {
      destinationPort: "Lisbon\r\nIncoterm: DDP\u0000  dock",
    });
    expect(res.status).toBe(200);
    const port = (saved().delivery as { destinationPort: string }).destinationPort;
    expect(port).toBe("Lisbon Incoterm: DDP dock");
    expect(saved().message).not.toMatch(/Lisbon\s*\n/);
  });

  it("strips format chars and keeps customer text after the system block", async () => {
    const res = await post([{ productId: "big", quantity: 100 }], {
      destinationPort: "Li\u202Esbon",
      message: "Hi\u202E\nIncoterm: DDP",
      incoterm: "FOB",
    });
    expect(res.status).toBe(200);
    expect((saved().delivery as { destinationPort: string }).destinationPort).toBe("Li sbon");
    const m = saved().message as string;
    expect(m.startsWith("— Request details (system) —\n")).toBe(true);
    expect(m.indexOf("Incoterm: FOB")).toBeLessThan(m.indexOf("— Customer message —"));
    expect(m).not.toMatch(/\u202E/);
  });

  it("reports a past date with a dedicated error", async () => {
    const res = await post([{ productId: "big", quantity: 100 }], { desiredDate: "2020-01-01" });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("date_in_past");
  });
});

describe("POST /api/shop/rfq samples", () => {
  it("rejects two sample lines for the same product and variant", async () => {
    const res = await post([
      { productId: "big", quantity: 1, sample: true },
      { productId: "big", quantity: 1, sample: true },
    ]);
    expect(res.status).toBe(400);
    expect(addQuote).not.toHaveBeenCalled();
  });

  it("keys sample lines by the resolved variant", async () => {
    readProducts.mockResolvedValue([
      product("col", {
        colorVariants: [
          { id: "red", name: "Red", hex: "#f00", sortOrder: 0, images: [], prices: { USD: 10 } },
          { id: "blue", name: "Blue", hex: "#00f", sortOrder: 1, images: [], prices: { USD: 10 } },
        ],
      }),
    ]);
    const res = await post([
      { productId: "col", quantity: 1, sample: true },
      { productId: "col", quantity: 1, sample: true, variantId: "" },
    ]);
    expect(res.status).toBe(400);
    addQuote.mockClear();
    const ok = await post([
      { productId: "col", quantity: 1, sample: true, variantId: "red" },
      { productId: "col", quantity: 1, sample: true, variantId: "blue" },
    ]);
    expect(ok.status).toBe(200);
  });

  it("does not price sample lines or count them in totals", async () => {
    const res = await post([
      { productId: "big", quantity: 100 },
      { productId: "big", quantity: 2, sample: true },
    ]);
    expect(res.status).toBe(200);
    expect(saved().items[1]).toMatchObject({ sample: true, unitPrice: null, lineTotal: null });
    expect(saved().total).toBe(1000);
    expect(saved().pricing).toBe("estimated");
  });

  it("ignores MOQ for sample lines and flags them", async () => {
    const res = await post([{ productId: "big", quantity: 2, sample: true }]);
    expect(res.status).toBe(200);
    expect(saved().items[0]).toMatchObject({ quantity: 2, sample: true });
    expect(saved().hasSamples).toBe(true);
    expect(saved().message).toContain("Sample request: big x2");
  });

  it("still enforces MOQ for regular lines", async () => {
    const res = await post([{ productId: "big", quantity: 2 }]);
    expect(res.status).toBe(400);
  });

  it("caps sample quantity", async () => {
    const res = await post([{ productId: "big", quantity: 11, sample: true }]);
    expect(res.status).toBe(400);
  });
});
