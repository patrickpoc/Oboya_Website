import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  PRODUCT_LIST_COLUMNS,
  disableMissingOptionalColumn,
  productToRow,
  rowToProduct,
  resetOptionalColumnsForTests,
  withoutDisabledColumns,
} from "@/lib/cms/server/products/row.server";
import type { ProductRow } from "@/lib/cms/server/products/row.server";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";

describe("optional product columns fallback", () => {
  beforeEach(() => resetOptionalColumnsForTests());

  it("ignores unrelated errors", () => {
    expect(disableMissingOptionalColumn(null)).toBe(false);
    expect(disableMissingOptionalColumn({ code: "42703", message: "column foo" })).toBe(false);
    expect(disableMissingOptionalColumn({ code: "23505", message: "sale_mode" })).toBe(false);
  });

  it("matches the column name as a whole word, not a substring", () => {
    expect(
      disableMissingOptionalColumn({ code: "42703", message: 'column "boosted_rank" does not exist' })
    ).toBe(false);
    expect(
      disableMissingOptionalColumn({ code: "42703", message: 'column "boost" of relation "cms_products" does not exist' })
    ).toBe(true);
  });

  it("drops sale_mode from reads and writes once missing, only once", () => {
    const err = { code: "42703", message: "column cms_products.sale_mode does not exist" };
    expect(disableMissingOptionalColumn(err)).toBe(true);
    expect(disableMissingOptionalColumn(err)).toBe(true);
    expect(withoutDisabledColumns(PRODUCT_LIST_COLUMNS).split(",")).not.toContain("sale_mode");
    expect(productToRow({ id: "a", saleMode: "stock" } as unknown as CmsProduct)).not.toHaveProperty(
      "sale_mode"
    );
  });

  it("fails closed for quote products when sale_mode is unavailable", () => {
    disableMissingOptionalColumn({ code: "42703", message: "column cms_products.sale_mode does not exist" });
    expect(() => productToRow({ id: "a", saleMode: "quote" } as unknown as CmsProduct)).toThrow(
      /20261021_product_sale_mode/
    );
    expect(() => productToRow({ id: "a", saleMode: "stock" } as unknown as CmsProduct)).not.toThrow();
  });

  it("drops boost once missing, only once, from select and row", () => {
    const err = { code: "PGRST204", message: "Could not find the 'boost' column" };
    expect(PRODUCT_LIST_COLUMNS.split(",")).toContain("boost");
    expect(disableMissingOptionalColumn(err)).toBe(true);
    expect(disableMissingOptionalColumn(err)).toBe(true);
    expect(withoutDisabledColumns(PRODUCT_LIST_COLUMNS).split(",")).not.toContain("boost");
    expect(productToRow({ id: "a", boost: 0 } as unknown as CmsProduct)).not.toHaveProperty("boost");
  });

  it("fails closed for boost > 0 when the boost column is unavailable", () => {
    disableMissingOptionalColumn({ code: "42703", message: "column cms_products.boost does not exist" });
    expect(() => productToRow({ id: "a", boost: 5 } as unknown as CmsProduct)).toThrow(
      /20261124_cms_products_boost/
    );
    expect(() => productToRow({ id: "a", boost: 0 } as unknown as CmsProduct)).not.toThrow();
  });

  it("maps boost from rows with normalization", () => {
    expect(rowToProduct({ id: "a" } as unknown as ProductRow).boost).toBe(0);
    expect(rowToProduct({ id: "a", boost: 150 } as unknown as ProductRow).boost).toBe(100);
  });
});

describe("multi taxonomy / media columns (20261205)", () => {
  beforeEach(() => resetOptionalColumnsForTests());
  const base = {
    id: "a",
    categoryId: "c1",
    subcategoryId: "s1",
    categoryIds: ["c1", "c2"],
    subcategoryIds: ["s1"],
    videos: [],
    relatedFilters: null,
  } as unknown as CmsProduct;

  it("round-trips arrays, videos and related filters", () => {
    const withExtras = {
      ...base,
      videos: [{ id: "v", kind: "youtube", url: "https://youtu.be/dQw4w9WgXcQ" }],
      relatedFilters: { mode: "off" },
    } as unknown as CmsProduct;
    const row = productToRow(withExtras);
    expect(row.category_ids).toEqual(["c1", "c2"]);
    const back = rowToProduct(row);
    expect(back.categoryIds).toEqual(["c1", "c2"]);
    expect(back.videos[0].kind).toBe("youtube");
    expect(back.relatedFilters).toEqual({ mode: "off" });
  });

  it("reads legacy rows without the new columns", () => {
    const p = rowToProduct({ id: "a", category_id: "c1", subcategory_id: "s1" } as unknown as ProductRow);
    expect(p.categoryIds).toEqual(["c1"]);
    expect(p.subcategoryIds).toEqual(["s1"]);
    expect(p.videos).toEqual([]);
    expect(p.relatedFilters).toBeNull();
  });

  it("drops the columns when missing and writes single columns", () => {
    for (const col of ["category_ids", "subcategory_ids", "videos", "related_filters"]) {
      expect(
        disableMissingOptionalColumn({ code: "PGRST204", message: `Could not find the '${col}' column` })
      ).toBe(true);
    }
    const cols = withoutDisabledColumns(PRODUCT_LIST_COLUMNS).split(",");
    expect(cols).toContain("category_id");
    for (const col of ["category_ids", "subcategory_ids", "videos", "related_filters"]) {
      expect(cols).not.toContain(col);
    }
    const row = productToRow({ ...base, categoryIds: ["c1"] } as unknown as CmsProduct);
    expect(row.category_id).toBe("c1");
    expect(row).not.toHaveProperty("category_ids");
  });

  it("fails closed when extra categories would be lost", () => {
    disableMissingOptionalColumn({ code: "42703", message: "column cms_products.category_ids does not exist" });
    expect(() => productToRow(base)).toThrow(/20261205/);
  });
});

describe("default_swatch_label column (20261205)", () => {
  beforeEach(() => resetOptionalColumnsForTests());
  const product = { id: "a", categoryId: "c", subcategoryId: "s", defaultSwatchLabel: "PQ9" } as unknown as CmsProduct;

  it("maps with a 2-char cap and falls back to empty for legacy rows", () => {
    const row = productToRow(product);
    expect(row.default_swatch_label).toBe("PQ");
    expect(rowToProduct(row).defaultSwatchLabel).toBe("PQ");
    expect(rowToProduct({ id: "a" } as unknown as ProductRow).defaultSwatchLabel).toBe("");
  });

  it("drops the column when missing, failing closed only if a label is set", () => {
    expect(disableMissingOptionalColumn({ code: "42703", message: "column cms_products.default_swatch_label does not exist" })).toBe(true);
    expect(() => productToRow(product)).toThrow(/20261205/);
    const row = productToRow({ ...product, defaultSwatchLabel: "" } as CmsProduct);
    expect(row).not.toHaveProperty("default_swatch_label");
    expect(withoutDisabledColumns(PRODUCT_LIST_COLUMNS).split(",")).not.toContain("default_swatch_label");
  });
});

describe("logistics column (20261214)", () => {
  beforeEach(() => resetOptionalColumnsForTests());
  const product = { id: "a", categoryId: "c", subcategoryId: "s", logistics: { unit: { lengthCm: 10 }, hsCode: "3917" } } as unknown as CmsProduct;

  it("maps both ways and reads legacy rows as empty", () => {
    const row = productToRow(product);
    expect(row.logistics).toEqual({ unit: { lengthCm: 10 }, hsCode: "3917" });
    expect(rowToProduct(row).logistics).toEqual({ unit: { lengthCm: 10 }, hsCode: "3917" });
    expect(rowToProduct({ id: "a" } as unknown as ProductRow).logistics).toEqual({});
    expect(PRODUCT_LIST_COLUMNS.split(",")).toContain("logistics");
  });

  it("drops the column when missing, failing closed only if logistics is filled", () => {
    expect(disableMissingOptionalColumn({ code: "42703", message: "column cms_products.logistics does not exist" })).toBe(true);
    expect(() => productToRow(product)).toThrow(/20261214/);
    expect(productToRow({ ...product, logistics: {} } as CmsProduct)).not.toHaveProperty("logistics");
    expect(withoutDisabledColumns(PRODUCT_LIST_COLUMNS).split(",")).not.toContain("logistics");
  });
});
