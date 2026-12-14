import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => false }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/cms/server/marketplace-config.server", () => ({
  readMarketplaceFiltersStrict: async () => ({
    categories: [{ id: "c", name: "C", subcategories: [{ id: "s", name: "S" }] }],
    filterOptions: { applications: [{ id: "a1", name: "A" }] },
  }),
}));
vi.mock("@/lib/cms/server/products.server", () => ({
  readProductSkuIndex: async () => [{ id: "other" }],
}));

import { validateProductWrite } from "@/lib/cms/server/product-validation.server";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";

const base = (over: Record<string, unknown> = {}) =>
  ({ id: "p", categoryIds: ["c"], subcategoryIds: ["s"], status: "published", ...over }) as unknown as CmsProduct;

describe("validateProductWrite", () => {
  it("accepts a valid product", async () => {
    expect((await validateProductWrite(base(), null)).error).toBeUndefined();
  });
  it("rejects bad videos and unknown related products", async () => {
    expect((await validateProductWrite(base({ videos: [{ url: "/x/a.mp4" }] }), null)).field).toBe("videos");
    expect((await validateProductWrite(base({ relatedProductIds: ["nope"] }), null)).field).toBe("relatedProductIds");
  });
  it("checks related filter caps and ids, truncating echoed ids", async () => {
    const custom = (rf: Record<string, unknown>) => base({ relatedFilters: { mode: "custom", ...rf } });
    const many = Array.from({ length: 51 }, () => "c");
    expect((await validateProductWrite(custom({ categoryIds: many }), null)).field).toBe("relatedFilters");
    const bad = await validateProductWrite(custom({ categoryIds: ["z".repeat(300)] }), null);
    expect(bad.error!.length).toBeLessThan(120);
    expect((await validateProductWrite(custom({ filterOptionIds: { applications: ["zz"] } }), null)).field).toBe("relatedFilters");
    expect((await validateProductWrite(custom({ filterOptionIds: { applications: ["a1"] } }), null)).error).toBeUndefined();
  });
  it("validates product and variant logistics", async () => {
    expect((await validateProductWrite(base({ logistics: { unit: { lengthCm: -2 } } }), null)).field).toBe("logistics");
    const variant = { id: "v", logistics: { hsCode: "x" } };
    expect((await validateProductWrite(base({ colorVariants: [variant] }), null)).field).toBe("logistics");
    expect((await validateProductWrite(base({ logistics: { unit: { lengthCm: 5 } } }), null)).error).toBeUndefined();
  });
});
