import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => false }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { normalizeTaxonomy } from "@/lib/shop/product-taxonomy";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";

describe("taxonomy merge", () => {
  it("normalizeTaxonomy puts a primary missing from the list first", () => {
    const n = normalizeTaxonomy({ categoryId: "a", categoryIds: ["b", "c"] });
    expect(n.categoryIds).toEqual(["a", "b", "c"]);
    expect(n.categoryId).toBe("a");
  });
  it("mergeProductUpdate: new primary without list replaces the old primary", async () => {
    const { mergeProductUpdate } = await import("@/lib/cms/server/product-writes.server");
    const previous = { id: "p", categoryId: "a", categoryIds: ["a", "b"], subcategoryId: "x", subcategoryIds: ["x"] } as unknown as CmsProduct;
    const merged = mergeProductUpdate({ id: "p", categoryId: "c", subcategoryId: "y" }, previous);
    expect(merged.categoryIds).toEqual(["c", "b"]);
    expect(merged.subcategoryIds).toEqual(["y"]);
  });
  it("mergeProductUpdate: edited list without primary drops the stale primary", async () => {
    const { mergeProductUpdate } = await import("@/lib/cms/server/product-writes.server");
    const previous = { id: "p", categoryId: "a", categoryIds: ["a", "b"] } as unknown as CmsProduct;
    const merged = mergeProductUpdate({ id: "p", categoryIds: ["b", "a"] }, previous);
    expect(merged.categoryId).toBe("b");
  });
});
