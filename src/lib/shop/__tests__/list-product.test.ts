import { describe, expect, it } from "vitest";
import { toListProduct } from "../list-product";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";

const long = "word ".repeat(80).trim();

describe("toListProduct", () => {
  const full = {
    id: "A",
    sku: "A",
    name: { en: "A" },
    shortDescription: { en: long, "pt-BR": "curto" },
    description: { en: "<p>x</p>" },
    seo: { title: {}, description: {} },
    specs: [{ label: "a", value: "b" }],
    documents: [],
    videos: [],
    logistics: { unitsPerPack: 4 },
    prices: { USD: 1 },
    colorVariants: [],
  } as unknown as CmsProduct;

  it("drops detail-only keys and keeps logistics + card fields", () => {
    const out = toListProduct(full) as Record<string, unknown>;
    for (const key of ["seo", "specs", "documents", "videos", "description"]) expect(key in out).toBe(false);
    for (const key of ["id", "sku", "name", "prices", "colorVariants", "logistics"]) expect(key in out).toBe(true);
  });

  it("truncates shortDescription per locale at a word boundary", () => {
    const sd = toListProduct(full).shortDescription as unknown as Record<string, string>;
    expect(sd.en.endsWith("…")).toBe(true);
    expect(sd.en.length).toBeLessThanOrEqual(181);
    expect(sd["pt-BR"]).toBe("curto");
  });
});
