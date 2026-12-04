import { describe, expect, it } from "vitest";
import {
  buildImportTemplateRows,
  buildImportWorkspaceFromRecords,
  IMPORT_SPREADSHEET_HEADERS,
  parseImportSpreadsheetBuffer,
} from "../parse-spreadsheet";
import { applyImportPatch, getImportChangedFields } from "../diff";
import { validateBulkImport } from "../validate";
import { buildProductRefs } from "@/lib/cms/bulk-update/product-refs";
import { createEmptyImportProduct } from "../empty-product";
import type { ImportCatalog } from "../types";

const existing = [createEmptyImportProduct({ id: "OLD-1", sku: "OLD-1" })];
const catalog: ImportCatalog = {
  categories: [
    { id: "cat-1", name: "Pots", subcategories: [{ id: "sub-1", name: "Small" }] },
    { id: "cat-2", name: "Tools", subcategories: [{ id: "sub-2", name: "Hand" }] },
  ],
  countries: [],
  filterOptions: { applications: [], cultures: [], certifications: [], countriesOfOrigin: [] },
  existingSkus: new Set(["old-1"]),
  existingIds: new Set(["OLD-1"]),
  productRefs: buildProductRefs(existing),
};

const build = (record: Record<string, string>) =>
  buildImportWorkspaceFromRecords({ records: [{ sku: "NEW-1", name_en: "New", ...record }], catalog });

describe("bulk import: lists, related, videos, swatch", () => {
  it("accepts multiple categories and subcategories, primary first", () => {
    const { rows, errors } = build({ categoryId: "cat-2;Pots", subcategoryId: "sub-2;sub-1" });
    expect(errors).toEqual([]);
    const { pending } = rows[0]!;
    expect(pending.categoryIds).toEqual(["cat-2", "cat-1"]);
    expect(pending.categoryId).toBe("cat-2");
    expect(pending.subcategoryIds).toEqual(["sub-2", "sub-1"]);
    expect(validateBulkImport(rows, catalog).filter((i) => i.status === "blocked")).toEqual([]);
  });

  it("legacy single category still works", () => {
    const { rows, errors } = build({ categoryId: "cat-1", subcategoryId: "sub-1" });
    expect(errors).toEqual([]);
    expect(rows[0]!.pending.categoryId).toBe("cat-1");
    expect(rows[0]!.pending.categoryIds).toEqual(["cat-1"]);
  });

  it("resolves related SKUs and reports unknown ones", () => {
    expect(build({ related_skus: "OLD-1" }).rows[0]!.pending.relatedProductIds).toEqual(["OLD-1"]);
    const bad = build({ related_skus: "OLD-1;NOPE" });
    expect(bad.errors[0]?.message).toMatch(/Unknown related SKU\(s\): NOPE/);
    expect(bad.rows[0]!.pending.relatedProductIds).toEqual([]);
  });

  it("parses video URLs and reports invalid ones", () => {
    const ok = build({ video_urls: "https://youtu.be/dQw4w9WgXcQ" });
    expect(ok.rows[0]!.pending.videos[0]).toMatchObject({
      kind: "youtube",
      url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    });
    expect(build({ video_urls: "ftp://x/y" }).errors[0]?.message).toMatch(/not valid/);
  });

  it("keeps default_swatch_label and reports that swatch_type needs colors", () => {
    const { rows, errors } = build({ default_swatch_label: "P", swatch_type: "variation" });
    expect(rows[0]!.pending.defaultSwatchLabel).toBe("P");
    expect(errors[0]?.message).toMatch(/swatch_type was not applied/);
    expect(build({ swatch_type: "stripes" }).errors[0]?.message).toMatch(/Invalid swatch_type/);
  });

  it("warns about stripped HTML in desc_* and tracks the change", () => {
    const { rows } = build({ desc_ptBR: "<p>ok</p><script>x()</script>" });
    const issues = validateBulkImport(rows, catalog);
    expect(issues.find((i) => i.field === "description")?.status).toBe("warning");
    expect(rows[0]!.changedFields).toContain("description");
  });

  it("flags unknown related ids and invalid videos on edited rows", () => {
    const { rows } = build({});
    const pending = {
      ...rows[0]!.pending,
      relatedProductIds: ["ghost"],
      videos: [{ id: "v", kind: "file" as const, url: "http://a/b.mp4" }],
    };
    const issues = validateBulkImport([{ ...rows[0]!, pending }], catalog);
    expect(issues.map((i) => i.field)).toEqual(expect.arrayContaining(["relatedProductIds", "videos"]));
  });

  it("a single-category table patch rebuilds the lists", () => {
    const { rows } = build({ categoryId: "cat-1;cat-2", subcategoryId: "sub-1" });
    const next = applyImportPatch(rows[0]!.pending, { categoryId: "cat-2", subcategoryId: "sub-2" });
    expect(next.categoryIds).toEqual(["cat-2"]);
    expect(next.subcategoryIds).toEqual(["sub-2"]);
    expect(getImportChangedFields(rows[0]!.original, next)).toContain("categoryId");
  });
});

describe("bulk import: templates and headers", () => {
  it("includes the new columns and stays aligned", () => {
    const { headers, sample } = buildImportTemplateRows();
    expect(headers).toEqual([...IMPORT_SPREADSHEET_HEADERS]);
    expect(headers).toEqual(
      expect.arrayContaining(["related_skus", "video_urls", "swatch_type", "default_swatch_label"])
    );
    expect(sample).toHaveLength(headers.length);
  });

  it("an old sheet without the new columns still parses", () => {
    const csv = "sku,name_en,categoryId,subcategoryId\nOLD-X,Thing,cat-1,sub-1\n";
    const { records, errors } = parseImportSpreadsheetBuffer(
      new TextEncoder().encode(csv).buffer as ArrayBuffer,
      "old.csv"
    );
    expect(errors).toEqual([]);
    const result = buildImportWorkspaceFromRecords({ records, catalog });
    expect(result.errors).toEqual([]);
    expect(result.rows[0]!.pending.categoryIds).toEqual(["cat-1"]);
  });
});
