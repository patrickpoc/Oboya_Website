import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import {
  applyPatchToProduct,
  createWorkspaceGroup,
  taxonomyOpsPatch,
} from "@/lib/cms/bulk-update/diff";
import { buildProductRefs } from "@/lib/cms/bulk-update/product-refs";
import {
  buildTemplateRows,
  mergeSpreadsheetIntoWorkspace,
  parseSpreadsheetBuffer,
} from "@/lib/cms/bulk-update/spreadsheet";
import { validateBulkUpdate } from "@/lib/cms/bulk-update/validate";
import { toBulkWritePayload } from "@/lib/cms/bulk-update/apply-sequential";
import { createEmptyImportProduct } from "@/lib/cms/bulk-import/empty-product";
import { BULK_SPREADSHEET_HEADERS } from "@/lib/cms/bulk-update/field-labels";
import type { BulkUpdateCatalog } from "@/lib/cms/bulk-update/types";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";

const catalogBase: Omit<BulkUpdateCatalog, "productRefs"> = {
  categories: [
    { id: "cat-1", name: "Pots", subcategories: [{ id: "sub-1", name: "Small" }] },
    { id: "cat-2", name: "Tools", subcategories: [{ id: "sub-2", name: "Hand" }] },
  ],
  countries: [],
  filterOptions: { applications: [], cultures: [], certifications: [], countriesOfOrigin: [] },
};

function product(id: string, extra: Partial<CmsProduct> = {}): CmsProduct {
  return {
    ...createEmptyImportProduct({ id, sku: id, categoryId: "cat-1", subcategoryId: "sub-1" }),
    name: { en: id, "pt-BR": "", es: "", "zh-CN": "" },
    ...extra,
  };
}

const products = [
  product("A-1", {
    colorVariants: [
      {
        id: "A-1-RED",
        sku: "A-1-RED",
        name: "Red",
        color: "#ff0000",
        image: "/red.jpg",
        sortOrder: 0,
        prices: {},
      },
    ],
  }),
  product("B-2"),
  product("C-3"),
];
const catalog: BulkUpdateCatalog = { ...catalogBase, productRefs: buildProductRefs(products) };

function sheet(rows: string[][]) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "S");
  const buffer = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  return parseSpreadsheetBuffer(buffer, "u.xlsx");
}

function merge(rows: string[][]) {
  const { records, errors } = sheet(rows);
  expect(errors).toEqual([]);
  return mergeSpreadsheetIntoWorkspace({
    records,
    productsBySku: new Map(products.map((p) => [p.sku.toLowerCase(), p])),
    existingRows: [],
    catalog,
    products,
  });
}

const parentOf = (result: ReturnType<typeof merge>) =>
  result.rows.find((row) => row.kind === "parent")!;

describe("bulk update: texts, lists, related, videos, swatch", () => {
  it("reads name/short/desc in four locales", () => {
    const result = merge([
      ["SKU", "name_en", "name_ptBR", "name_es", "name_zhCN", "short_en", "short_zhCN", "desc_es", "desc_zhCN"],
      ["A-1", "Pot", "Vaso", "Maceta", "花盆", "Small pot", "小花盆", "<p>Hola</p>", "<p>你好</p>"],
    ]);
    expect(result.errors).toEqual([]);
    const row = parentOf(result);
    expect(row.pending.name).toEqual({ en: "Pot", "pt-BR": "Vaso", es: "Maceta", "zh-CN": "花盆" });
    expect(row.pending.shortDescription.en).toBe("Small pot");
    expect(row.pending.shortDescription["zh-CN"]).toBe("小花盆");
    expect(row.pending.description.es).toBe("<p>Hola</p>");
    expect(row.changedFields).toEqual(
      expect.arrayContaining(["nameEn", "namePt", "nameEs", "nameZh", "shortEn", "shortZh", "descEs", "descZh"])
    );
    expect(row.changedFields).not.toContain("descEn");
  });

  it("sets multiple categories and subcategories, primary first", () => {
    const result = merge([
      ["SKU", "Category", "Subcategory"],
      ["B-2", "cat-2;cat-1", "sub-2;Small"],
    ]);
    expect(result.errors).toEqual([]);
    const { pending, changedFields } = parentOf(result);
    expect(pending.categoryIds).toEqual(["cat-2", "cat-1"]);
    expect(pending.categoryId).toBe("cat-2");
    expect(pending.subcategoryIds).toEqual(["sub-2", "sub-1"]);
    expect(pending.subcategoryId).toBe("sub-2");
    expect(changedFields).toEqual(expect.arrayContaining(["categoryId", "subcategoryId"]));
    expect(validateBulkUpdate(result.rows, catalog).filter((i) => i.status === "blocked")).toEqual([]);
  });

  it("reports unknown categories and keeps the product unchanged", () => {
    const result = merge([["SKU", "Category"], ["B-2", "cat-2;nope"]]);
    expect(result.errors[0]?.message).toMatch(/Unknown category "nope"/);
    expect(parentOf(result).pending.categoryIds).toEqual(["cat-1"]);
  });

  it("resolves related SKUs to ids and rejects unknown ones", () => {
    const ok = merge([["SKU", "related_skus"], ["A-1", "B-2; c-3; A-1"]]);
    expect(ok.errors).toEqual([]);
    expect(parentOf(ok).pending.relatedProductIds).toEqual(["B-2", "C-3"]);

    const bad = merge([["SKU", "related_skus"], ["A-1", "B-2;ZZZ"]]);
    expect(bad.errors[0]?.message).toMatch(/Unknown related SKU\(s\): ZZZ/);
    expect(parentOf(bad).pending.relatedProductIds).toEqual([]);
  });

  it("parses video URLs and rejects bad hosts", () => {
    const ok = merge([
      ["SKU", "video_urls"],
      ["A-1", "https://youtu.be/dQw4w9WgXcQ; https://vimeo.com/76979871"],
    ]);
    expect(ok.errors).toEqual([]);
    expect(parentOf(ok).pending.videos.map((v) => [v.kind, v.url])).toEqual([
      ["youtube", "https://www.youtube.com/watch?v=dQw4w9WgXcQ"],
      ["vimeo", "https://vimeo.com/76979871"],
    ]);
    const bad = merge([["SKU", "video_urls"], ["A-1", "https://evil.example.com/v.mp4"]]);
    expect(bad.errors[0]?.message).toMatch(/not a YouTube\/Vimeo link/);
    expect(parentOf(bad).pending.videos).toEqual([]);
  });

  it("applies swatch_type and swatch_label on color rows, default label on the parent", () => {
    const result = merge([
      ["SKU", "swatch_type", "swatch_label", "default_swatch_label"],
      ["A-1", "", "", "P"],
      ["A-1-RED", "variation", "GG", ""],
    ]);
    expect(result.errors).toEqual([]);
    const parent = parentOf(result);
    expect(parent.pending.defaultSwatchLabel).toBe("P");
    const variant = parent.pending.colorVariants[0]!;
    expect(variant.swatchType).toBe("label");
    expect(variant.swatchLabel).toBe("GG");
    const child = result.rows.find((row) => row.kind === "variant")!;
    expect(child.changedFields).toEqual(expect.arrayContaining(["variantSwatchType", "variantSwatchLabel"]));

    const invalid = merge([["SKU", "swatch_type"], ["A-1-RED", "stripes"]]);
    expect(invalid.errors[0]?.message).toMatch(/Invalid swatch_type/);
  });

  it("blocks a variation swatch without letters", () => {
    const result = merge([["SKU", "swatch_type"], ["A-1-RED", "variation"]]);
    const issues = validateBulkUpdate(result.rows, catalog);
    expect(issues.some((i) => i.field === "variantSwatchLabel" && i.status === "blocked")).toBe(true);
  });

  it("still parses a legacy sheet with the old headers", () => {
    const result = merge([
      ["Brand", "SKU", "MOQ", "Category", "Subcategory", "Price USD"],
      ["x", "B-2", "5", "cat-2", "sub-2", "12"],
    ]);
    expect(result.errors).toEqual([]);
    const { pending } = parentOf(result);
    expect(pending.moq).toBe(5);
    expect(pending.categoryIds).toEqual(["cat-2"]);
    expect(pending.subcategoryIds).toEqual(["sub-2"]);
    expect(pending.prices.USD).toBe(12);
  });
});

describe("bulk update: lists stay in sync", () => {
  it("a lone categoryId replaces the primary and keeps the rest (no stale list)", () => {
    const original = product("B-2", {
      categoryId: "cat-1",
      categoryIds: ["cat-1", "cat-2"],
      subcategoryIds: ["sub-1"],
    });
    const next = applyPatchToProduct(original, { categoryId: "cat-2", subcategoryId: "sub-2" });
    expect(next.categoryIds).toEqual(["cat-2"]);
    expect(next.categoryId).toBe("cat-2");
    expect(next.subcategoryIds).toEqual(["sub-2"]);
  });

  it("explicit lists win over the single fields", () => {
    const next = applyPatchToProduct(product("B-2"), { categoryId: "cat-1", categoryIds: ["cat-2", "cat-1"] });
    expect(next.categoryIds).toEqual(["cat-2", "cat-1"]);
    expect(next.categoryId).toBe("cat-2");
  });

  it("set / add / remove column actions keep the primary", () => {
    const base = product("B-2", { categoryIds: ["cat-1"] });
    expect(taxonomyOpsPatch(base, [{ kind: "category", mode: "add", ids: ["cat-2"] }]).categoryIds).toEqual([
      "cat-1",
      "cat-2",
    ]);
    expect(taxonomyOpsPatch(base, [{ kind: "category", mode: "set", ids: ["cat-2", "cat-1"] }]).categoryIds).toEqual([
      "cat-2",
      "cat-1",
    ]);
    const two = product("B-2", { categoryIds: ["cat-1", "cat-2"] });
    expect(taxonomyOpsPatch(two, [{ kind: "category", mode: "remove", ids: ["cat-1"] }]).categoryIds).toEqual([
      "cat-2",
    ]);
  });
});

describe("bulk update: validation of content", () => {
  function issuesFor(patch: Parameters<typeof applyPatchToProduct>[1]) {
    const [row] = createWorkspaceGroup(product("B-2"));
    const pending = applyPatchToProduct(row!.pending, patch);
    return validateBulkUpdate([{ ...row!, pending, changedFields: [] }], catalog);
  }

  it("warns when description HTML would be stripped", () => {
    const issues = issuesFor({ descEn: "<p>ok</p><script>alert(1)</script>" });
    expect(issues.find((i) => i.field === "descEn")?.status).toBe("warning");
    expect(issuesFor({ descEn: "<p>fine</p><ul><li>x</li></ul>" })).toEqual([]);
  });

  it("blocks unknown related ids and invalid videos, and orphan subcategories", () => {
    expect(issuesFor({ relatedProductIds: ["ghost"] })[0]).toMatchObject({
      field: "relatedProductIds",
      status: "blocked",
    });
    expect(issuesFor({ videoUrls: ["http://example.com/a.mp4"] })[0]).toMatchObject({
      field: "videos",
      status: "blocked",
    });
    expect(issuesFor({ subcategoryIds: ["sub-2"] })[0]).toMatchObject({
      field: "subcategoryId",
      status: "blocked",
    });
  });
});

describe("bulk update: write payload and template", () => {
  it("sends only the edited description locales", () => {
    const original = product("B-2", { description: { en: "<p>a</p>", "pt-BR": "", es: "", "zh-CN": "" } });
    const pending = applyPatchToProduct(original, { descEs: "<p>b</p>" });
    const payload = toBulkWritePayload(pending, original);
    expect(payload.description).toEqual({ es: "<p>b</p>" });
    expect(toBulkWritePayload(original, original)).not.toHaveProperty("description");
  });

  it("template lists the new headers and aligned sample rows", () => {
    const { headers, sample, colorSample } = buildTemplateRows();
    expect(headers).toEqual([...BULK_SPREADSHEET_HEADERS]);
    expect(headers).toEqual(
      expect.arrayContaining([
        "name_en", "name_ptBR", "name_es", "name_zhCN",
        "short_en", "short_zhCN", "desc_en", "desc_zhCN",
        "related_skus", "video_urls", "swatch_type", "swatch_label", "default_swatch_label",
        "Category", "Subcategory",
      ])
    );
    expect(sample).toHaveLength(headers.length);
    expect(colorSample).toHaveLength(headers.length);
    expect(sample[headers.indexOf("related_skus")]).toBe("SKU-002;SKU-003");
    expect(colorSample[headers.indexOf("swatch_type")]).toBe("variation");
  });
});

describe("bulk update: logistics columns", () => {
  it("merges parent and color-row cells and detects the change", () => {
    const result = merge([
      ["SKU", "unit_length_cm", "unit_width_cm", "unit_height_cm", "units_per_case", "hs_code"],
      ["A-1", "30", "20", "10", "12", "3917.40.00"],
      ["A-1-RED", "31", "", "", "", ""],
    ]);
    expect(result.errors).toEqual([]);
    const parent = parentOf(result);
    expect(parent.pending.logistics).toEqual({
      unit: { lengthCm: 30, widthCm: 20, heightCm: 10 },
      case: { unitsPerCase: 12 },
      hsCode: "3917.40.00",
    });
    expect(parent.changedFields).toContain("logistics");
    const child = result.rows.find((row) => row.kind === "variant")!;
    expect(child.pending.colorVariants[0].logistics).toEqual({ unit: { lengthCm: 31 } });
    expect(child.changedFields).toContain("variantLogistics");
  });

  it("reports invalid cells and keeps the product untouched", () => {
    const { records } = sheet([["SKU", "unit_length_cm", "origin_iso"], ["B-2", "-4", "BRA"]]);
    const result = mergeSpreadsheetIntoWorkspace({
      records,
      productsBySku: new Map(products.map((p) => [p.sku.toLowerCase(), p])),
      existingRows: [],
      catalog,
      products,
    });
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.rows.find((row) => row.kind === "parent")!.pending.logistics).toEqual({});
  });

  it("advertises the logistics columns in the template", () => {
    expect(buildTemplateRows().headers).toEqual(expect.arrayContaining(["unit_length_cm", "pallet_stackable", "hs_code", "origin_iso"]));
  });
});

