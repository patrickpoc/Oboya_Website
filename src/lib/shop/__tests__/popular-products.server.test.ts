import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => false }));
vi.mock("@/lib/supabase/admin", () => ({
  isServiceRoleConfigured: () => false,
  createServiceClient: vi.fn(),
}));

const readFile = vi.fn();
vi.mock("node:fs/promises", () => ({ readFile }));

describe("readPopularQuoteProductIds", () => {
  beforeEach(() => {
    vi.resetModules();
    readFile.mockReset();
  });

  it("ranks product ids from the local quote file", async () => {
    readFile.mockResolvedValue(
      JSON.stringify([
        { type: "quote", data: { items: [{ productId: "sku-a" }, { productId: "sku-b" }] } },
        { type: "quote", data: { items: [{ productId: "sku-a" }, { productId: "sku-a" }] } },
        { type: "contact", data: { items: [{ productId: "sku-c" }] } },
      ])
    );

    const { readPopularQuoteProductIds } = await import(
      "@/lib/shop/checkout/popular-products.server"
    );
    await expect(readPopularQuoteProductIds()).resolves.toEqual(["sku-a", "sku-b"]);
  });

  it("ignores quotes older than 90 days but keeps undated rows", async () => {
    const day = 24 * 60 * 60 * 1000;
    const old = new Date(Date.now() - 100 * day).toISOString();
    const recent = new Date(Date.now() - 10 * day).toISOString();
    const { countProductIds } = await import("@/lib/shop/checkout/popular-products.server");
    const rows = [
      { type: "quote", createdAt: old, data: { items: [{ productId: "old" }] } },
      { type: "quote", createdAt: recent, data: { items: [{ productId: "new" }] } },
      { type: "quote", data: { items: [{ productId: "undated" }] } },
    ];
    expect(countProductIds(rows, { since: Date.now() - 90 * day })).toEqual(["new", "undated"]);
  });
});
