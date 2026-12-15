import { describe, expect, it } from "vitest";
import { normalizeShopConfig } from "@/lib/cms/shop-config/defaults";
import { buildCatalogRows, catalogFilename, resolveCatalogExportParams, safeCell, toCsv, type CatalogExportLabels } from "@/lib/shop/catalog-export";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";

const labels: CatalogExportLabels = {
  columns: { sku: "SKU", name: "Name", variant: "Var", category: "Cat", subcategory: "Sub", moq: "MOQ", saleMode: "Mode", specs: "Specs", logistics: "Log" },
  saleMode: { stock: "Priced", quote: "On demand" },
  logistics: {},
};
const cats = [{ id: "c1", name: "Pots", subcategories: [{ id: "s1", name: "Round" }] }];
const base = {
  id: "A", sku: "A-1", status: "published", moq: 10, categoryId: "c1", subcategoryId: "s1", categoryIds: ["c1"], subcategoryIds: ["s1"],
  name: { en: "=Pot", "pt-BR": "Vaso", es: "", "zh-CN": "" }, prices: { USD: 9 }, colorVariants: [], specs: [{ label: "Size", value: "1L" }],
  unlimitedStock: true, stockQuantity: null, availability: { BR: true }, images: [], defaultColor: "", defaultColorName: {},
} as unknown as CmsProduct;

describe("catalog export", () => {
  it("builds localized rows without prices, skipping unpublished and other markets", () => {
    const rows = buildCatalogRows(
      [base, { ...base, id: "B", sku: "B-1", status: "draft" } as CmsProduct, { ...base, id: "C", sku: "C-1", availability: { US: true } } as unknown as CmsProduct],
      cats, { locale: "pt-BR", labels, countryCode: "BR" }
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ sku: "A-1", name: "Vaso", category: "Pots", subcategory: "Round", moq: 10, saleMode: "Priced", specs: "Size: 1L" });
    expect(JSON.stringify(rows)).not.toContain("9");
  });
  it("neutralises formulas in csv", () => {
    expect(safeCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(toCsv(buildCatalogRows([base], cats, { locale: "en", labels }), labels)).toContain("'=Pot");
  });
  it("builds filenames", () => {
    expect(catalogFilename("csv", "Cultures/X", new Date("2026-01-02"))).toBe("oboya-catalog-cultures-x-2026-01-02.csv");
  });
  it("old configs normalize downloads to off", () => {
    expect(normalizeShopConfig({}).catalogDownload).toEqual({ enabled: false, pdf: false, csv: false, xlsx: false });
  });
});

describe("resolveCatalogExportParams", () => {
  const categories = [{ id: "c1", name: "Pots", slug: "pots-slug" }];
  const countries = [{ code: "BR" }, { code: "US", active: false }];
  it("maps id and slug to the same canonical id and upper-cases country (same cache key)", () => {
    const a = resolveCatalogExportParams("c1", "br", categories, countries);
    const b = resolveCatalogExportParams("pots-slug", "BR", categories, countries);
    expect(a).toEqual({ ok: true, categoryId: "c1", country: "BR" });
    expect(b).toEqual(a);
  });
  it("allows the whole catalog", () => {
    expect(resolveCatalogExportParams("", "", categories, countries)).toEqual({ ok: true, categoryId: "", country: "" });
  });
  it("rejects unknown category before country, and inactive/unknown countries", () => {
    expect(resolveCatalogExportParams("nope", "ZZ", categories, countries)).toEqual({ ok: false, error: "category" });
    expect(resolveCatalogExportParams("c1", "ZZ", categories, countries)).toEqual({ ok: false, error: "country" });
    expect(resolveCatalogExportParams("", "US", categories, countries)).toEqual({ ok: false, error: "country" });
  });
});
