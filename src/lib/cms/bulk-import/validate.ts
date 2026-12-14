import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import type {
  ImportCatalog,
  ImportEditableField,
  ImportValidationIssue,
  ImportWorkspaceRow,
} from "@/lib/cms/bulk-import/types";
import { validateLogistics } from "@/lib/shop/product-logistics";
import { PRODUCT_BOOST_MAX, PRODUCT_BOOST_MIN } from "@/lib/shop/boost";
import { imageUrlProblem } from "@/lib/cms/bulk-import/images";
import { IMPORT_FIELD_LABELS } from "@/lib/cms/bulk-import/types";
import { isValidVariationLabel, validateColorVariants } from "@/lib/shop/color-variants";
import { normalizeTaxonomy } from "@/lib/shop/product-taxonomy";
import { MAX_MANUAL_RELATED_PRODUCTS } from "@/lib/shop/related-products";
import { validateProductVideos } from "@/lib/cms/product-videos-validation";
import { htmlWouldBeStripped } from "@/lib/cms/html-strip-warning";
import { validateProductDescriptionHtml } from "@/lib/cms/sanitize-rich-html.shared";

function hasAnyName(product: CmsProduct): boolean {
  return Object.values(product.name ?? {}).some((value) => Boolean(value?.trim()));
}

function hasAnyPrice(product: CmsProduct): boolean {
  return Object.values(product.prices ?? {}).some((price) => Number(price) > 0);
}

function hasAnyMarket(product: CmsProduct): boolean {
  const map = product.enabledCountries ?? product.availability ?? {};
  return Object.values(map).some(Boolean);
}

function subcategoryBelongsToCategory(
  catalog: ImportCatalog,
  categoryId: string,
  subcategoryId: string
): boolean {
  if (!categoryId || !subcategoryId) return !subcategoryId;
  const category = catalog.categories.find((item) => item.id === categoryId);
  if (!category) return false;
  return category.subcategories.some((sub) => sub.id === subcategoryId);
}

function pushIssue(
  issues: ImportValidationIssue[],
  row: ImportWorkspaceRow,
  field: ImportEditableField | "product",
  status: ImportValidationIssue["status"],
  message: string,
  suggestedAction: string
) {
  issues.push({
    productId: row.productId,
    sku: row.pending.sku || row.original.sku,
    field,
    currentValue: "",
    requestedValue: "",
    status,
    message,
    suggestedAction,
  });
}

function validateRow(
  row: ImportWorkspaceRow,
  catalog: ImportCatalog,
  batchSkus: Map<string, string[]>
): ImportValidationIssue[] {
  const issues: ImportValidationIssue[] = [];
  const product = row.pending;
  const sku = product.sku?.trim() ?? "";

  // id === sku (identity)
  if (!sku) {
    pushIssue(issues, row, "sku", "blocked", "SKU is required.", "Fill the SKU field.");
  } else {
    if (product.id !== sku) {
      pushIssue(
        issues,
        row,
        "sku",
        "blocked",
        `Product id must equal SKU (got id="${product.id}", sku="${sku}").`,
        "Set id = sku."
      );
    }
    if (catalog.existingSkus.has(sku.toLowerCase()) || catalog.existingIds.has(sku)) {
      pushIssue(
        issues,
        row,
        "sku",
        "blocked",
        `SKU "${sku}" already exists (parent, color, or legacy id).`,
        "Use a new unique SKU."
      );
    } else {
      const dupes = batchSkus.get(sku.toLowerCase()) ?? [];
      if (dupes.length > 1) {
        pushIssue(
          issues,
          row,
          "sku",
          "blocked",
          `Duplicate SKU "${sku}" in this import batch.`,
          "Make each SKU unique in the spreadsheet."
        );
      }
    }
  }

  const moq = Number(product.moq);
  if (!Number.isFinite(moq) || moq < 1 || !Number.isInteger(moq)) {
    pushIssue(
      issues,
      row,
      "moq",
      "blocked",
      "MOQ must be an integer ≥ 1.",
      "Enter a valid MOQ."
    );
  }

  const boost = Number(product.boost ?? 0);
  if (!Number.isInteger(boost) || boost < PRODUCT_BOOST_MIN || boost > PRODUCT_BOOST_MAX) {
    pushIssue(
      issues,
      row,
      "boost",
      "blocked",
      `Boost must be a whole number from ${PRODUCT_BOOST_MIN} to ${PRODUCT_BOOST_MAX}.`,
      "Enter a valid boost (0 keeps the normal order)."
    );
  }

  const logisticsError =
    validateLogistics(product.logistics) ??
    (product.colorVariants ?? []).map((v) => validateLogistics(v.logistics)).find(Boolean);
  if (logisticsError) {
    pushIssue(issues, row, "logistics", "blocked", logisticsError, "Fix the logistics values.");
  }

  const { categoryIds, subcategoryIds } = normalizeTaxonomy(product);
  if (categoryIds.length > 0) {
    if (categoryIds.some((id) => !catalog.categories.some((c) => c.id === id))) {
      pushIssue(
        issues,
        row,
        "categoryId",
        "blocked",
        `${IMPORT_FIELD_LABELS.categoryId} is invalid.`,
        "Select an existing category."
      );
    }
  } else {
    pushIssue(
      issues,
      row,
      "categoryId",
      "blocked",
      "Category is required.",
      "Select a category."
    );
  }

  if (
    subcategoryIds.some(
      (sub) => !categoryIds.some((cat) => subcategoryBelongsToCategory(catalog, cat, sub))
    )
  ) {
    pushIssue(
      issues,
      row,
      "subcategoryId",
      "blocked",
      "Subcategory does not belong to the selected categories.",
      "Pick a matching subcategory."
    );
  }

  for (const locale of ["en", "pt-BR", "es", "zh-CN"] as const) {
    const html = product.description?.[locale] ?? "";
    try {
      validateProductDescriptionHtml(html, `Description (${locale})`);
    } catch (error) {
      pushIssue(
        issues,
        row,
        "description",
        "blocked",
        error instanceof Error ? error.message : "Invalid description.",
        "Shorten the description or remove images."
      );
      continue;
    }
    if (htmlWouldBeStripped(html)) {
      pushIssue(
        issues,
        row,
        "description",
        "warning",
        `Description (${locale}) contains HTML that is not allowed; it will be stripped when saved.`,
        "Use only basic formatting (paragraphs, headings, lists, links, images)."
      );
    }
  }

  const related = product.relatedProductIds ?? [];
  if (related.length > MAX_MANUAL_RELATED_PRODUCTS) {
    pushIssue(
      issues,
      row,
      "relatedProductIds",
      "blocked",
      `At most ${MAX_MANUAL_RELATED_PRODUCTS} related products can be chosen by hand.`,
      "Remove some related SKUs."
    );
  } else if (catalog.productRefs) {
    const unknown = related.filter((id) => !catalog.productRefs!.idToSku.has(id));
    if (unknown.length > 0) {
      pushIssue(
        issues,
        row,
        "relatedProductIds",
        "blocked",
        `Unknown related product(s): ${unknown.join(", ")}.`,
        "Use SKUs of existing products."
      );
    }
  }

  const videosError = validateProductVideos(product.videos ?? []);
  if (videosError) {
    pushIssue(
      issues,
      row,
      "videos",
      "blocked",
      videosError,
      "Use YouTube/Vimeo links or https:// video files."
    );
  }

  const defaultLabel = (product.defaultSwatchLabel ?? "").trim();
  if (defaultLabel && !isValidVariationLabel(defaultLabel)) {
    pushIssue(
      issues,
      row,
      "defaultSwatchLabel",
      "blocked",
      "Default variation label must be 1–2 letters or digits.",
      "Use e.g. S, M or 10."
    );
  }
  if ((product.colorVariants?.length ?? 0) > 0) {
    const variantError = validateColorVariants(product.colorVariants, {
      defaultColor: product.defaultColor,
      defaultColorName: product.defaultColorName,
      defaultSwatchLabel: product.defaultSwatchLabel,
    });
    if (variantError) {
      pushIssue(issues, row, "product", "blocked", variantError, "Fix the color/variation rows.");
    }
  }

  (product.images ?? []).forEach((url, index) => {
    const problem = imageUrlProblem(url ?? "");
    if (problem) {
      pushIssue(
        issues,
        row,
        "images",
        "blocked",
        `Image ${index + 1}: ${problem}`,
        "Fix the link, upload a file, or pick from the media library."
      );
    }
  });
  if ((product.imageColorIds ?? []).length !== (product.images ?? []).length) {
    pushIssue(
      issues,
      row,
      "images",
      "blocked",
      "Image color assignments do not match the image list.",
      "Re-select the images for this product."
    );
  }

  const shortValues = Object.values(product.shortDescription ?? {}).map((v) => (v ?? "").trim());
  if (shortValues.some(Boolean) && shortValues.some((v) => !v)) {
    pushIssue(
      issues,
      row,
      "shortDescription",
      "warning",
      "Short description is missing in some languages.",
      "Fill all four languages, or leave them to fall back to English."
    );
  }

  if (!hasAnyName(product)) {
    pushIssue(
      issues,
      row,
      "name",
      "blocked",
      "At least one product name locale is required.",
      "Fill name_en or name_ptBR."
    );
  }

  if (product.status === "published") {
    if (product.saleMode !== "quote" && !hasAnyPrice(product)) {
      pushIssue(
        issues,
        row,
        "product",
        "warning",
        "Published product has no prices.",
        "Add at least one price or keep as draft."
      );
    }
    if (!hasAnyMarket(product)) {
      pushIssue(
        issues,
        row,
        "product",
        "warning",
        "Published product has no markets enabled.",
        "Enable markets after import or keep as draft."
      );
    }
  }

  return issues;
}

export function validateBulkImport(
  rows: ImportWorkspaceRow[],
  catalog: ImportCatalog
): ImportValidationIssue[] {
  const batchSkus = new Map<string, string[]>();
  for (const row of rows) {
    const skuKey = row.pending.sku.trim().toLowerCase();
    if (skuKey) {
      const list = batchSkus.get(skuKey) ?? [];
      list.push(row.productId);
      batchSkus.set(skuKey, list);
    }
  }

  return rows.flatMap((row) => validateRow(row, catalog, batchSkus));
}

export function summarizeImportValidation(issues: ImportValidationIssue[]) {
  return {
    blockedCount: issues.filter((issue) => issue.status === "blocked").length,
    warningCount: issues.filter((issue) => issue.status === "warning").length,
  };
}

export function issuesForImportProduct(
  issues: ImportValidationIssue[],
  productId: string,
  field?: ImportEditableField | "product"
) {
  return issues.filter(
    (issue) =>
      issue.productId === productId && (field ? issue.field === field : true)
  );
}
