import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/shop/checkout/popular-products.server", () => ({
  readPopularQuoteProductIds: async () => ["pub", "draft", "gone", "missing"],
}));
const readProducts = vi.fn();
vi.mock("@/lib/cms/server/products.server", () => ({ readProducts }));

describe("GET /api/shop/popular", () => {
  it("returns only published, non-deleted ids", async () => {
    readProducts.mockResolvedValue([
      { id: "pub", status: "published", deletedAt: null },
      { id: "draft", status: "draft" },
      { id: "gone", status: "published", deletedAt: "2026-01-01" },
    ]);
    const { GET } = await import("./route");
    expect(await (await GET()).json()).toEqual({ ids: ["pub"] });
  });

  it("returns empty ids on failure", async () => {
    readProducts.mockRejectedValue(new Error("db"));
    const { GET } = await import("./route");
    expect(await (await GET()).json()).toEqual({ ids: [] });
  });
});
