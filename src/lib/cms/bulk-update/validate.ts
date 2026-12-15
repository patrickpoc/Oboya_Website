import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import {
  applyPatchToProduct,
  formatFieldValue,
  getChangedFields,
  productHasPendingChanges,
  createWorkspaceGroup,
} from "@/lib/cms/bulk-update/diff";
import { BULK_FIELD_LABELS } from "@/lib/cms/bulk-update/field-labels";
import type {
  BulkEditableField,
  BulkProductPatch,
  BulkUpdateCatalog,
  BulkValidationIssue,
  BulkWorkspaceRow,
} from "@/lib/cms/bulk-update/types";
import { imageUrlProblem } from "@/lib/cms/bulk-import/images";
import { validateLogistics } from "@/lib/shop/product-logistics";
import { PRODUCT_BOOST_MAX, PRODUCT_BOOST_MIN } from "@/lib/shop/boost";
import { isValidVariationLabel, validateColorVariants } from "@/lib/shop/color-variants";
import { normalizeTaxonomy } from "@/lib/shop/product-taxonomy";
import { MAX_MANUAL_RELATED_PRODUCTS } from "@/lib/shop/related-products";
import { validateProductVideos } from "@/lib/cms/product-videos-validation";
import { htmlWouldBeStripped } from "@/lib/cms/html-strip-warning";
import { validateProductDescriptionHtml } from "@/lib/cms/sanitize-rich-html.shared";
import { BULK_TEXT_FIELDS, bulkTextValue, getInvalidVideoUrls, type BulkTextField } from "@/lib/cms/bulk-update/diff";
import { isAllowlistedImageSrc } from "@/lib/shop/image-host";

function optionIdsForGroup(
  catalog: BulkUpdateCatalog,
  groupId: string
): Set<string> {
  return new Set((catalog.filterOptions[groupId] ?? []).map((opt) => opt.id));
}

function subcategoryBelongsToCategory(
  catalog: BulkUpdateCatalog,
  categoryId: string,
  subcategoryId: string
): boolean {
  if (!categoryId || !subcategoryId) return !subcategoryId;
  const category = catalog.categories.find((item) => item.id === categoryId);
  if (!category) return false;
  return category.subcategories.some((sub) => sub.id === subcategoryId);
}

function hasAnyName(product: CmsProduct): boolean {
  return Object.values(product.name ?? {}).some((value) => Boolean(value?.trim()));
}

function hasAnyMarket(product: CmsProduct): boolean {
  const map = product.enabledCountries ?? product.availability ?? {};
  return Object.values(map).some(Boolean);
}

function hasAnyPrice(product: CmsProduct): boolean {
  return Object.values(product.prices ?? {}).some((price) => Number(price) > 0);
}

function pushIssue(
  issues: BulkValidationIssue[],
  row: BulkWorkspaceRow,
  field: BulkEditableField | "product" | "colorVariants",
  status: BulkValidationIssue["status"],
  message: string,
  suggestedAction: string
) {
  issues.push({
    productId: row.productId,
    sku: row.matchedSku || row.pending.sku || row.original.sku,
    field,
    currentValue:
      field === "product" || field === "colorVariants"
        ? ""
        : formatFieldValue(field, row.original, row.variantId),
    requestedValue:
      field === "product" || field === "colorVariants"
        ? ""
        : formatFieldValue(field, row.pending, row.variantId),
    status,
    ...(row.kind === "variant" ? { variantId: row.variantId } : {}),
    message,
    suggestedAction,
  });
}

function validateParentRow(
  row: BulkWorkspaceRow,
  catalog: BulkUpdateCatalog
): BulkValidationIssue[] {
  const issues: BulkValidationIssue[] = [];
  const product = row.pending;
  const changed = new Set(
    getChangedFields(row.original, row.pending, { kind: "parent" })
  );

  if (changed.has("moq")) {
    const moq = Number(product.moq);
    if (!Number.isFinite(moq) || moq < 1 || !Number.isInteger(moq)) {
      pushIssue(
        issues,
        row,
        "moq",
        "blocked",
        "MOQ must be an integer greater than or equal to 1.",
        "Enter a valid MOQ (e.g. 1, 10, 100)."
      );
    }
  }

  if (changed.has("boost")) {
    const boost = Number(product.boost);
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
  }

  if (changed.has("categoryId") || changed.has("subcategoryId")) {
    const { categoryIds, subcategoryIds } = normalizeTaxonomy(product);
    const unknownCategory = categoryIds.find(
      (id) => !catalog.categories.some((c) => c.id === id)
    );
    if (unknownCategory) {
      pushIssue(
        issues,
        row,
        "categoryId",
        "blocked",
        `${BULK_FIELD_LABELS.categoryId} "${unknownCategory}" is not a valid category.`,
        "Select an existing category."
      );
    }
    if (subcategoryIds.length > 0 && categoryIds.length === 0) {
      pushIssue(
        issues,
        row,
        "subcategoryId",
        "blocked",
        "Subcategory requires a category.",
        "Select a category first, then a compatible subcategory."
      );
    } else {
      // A subcategory is valid when it belongs to any of the product's categories.
      const orphan = subcategoryIds.find(
        (sub) => !categoryIds.some((cat) => subcategoryBelongsToCategory(catalog, cat, sub))
      );
      if (orphan) {
        pushIssue(
          issues,
          row,
          "subcategoryId",
          "blocked",
          `Subcategory "${orphan}" is not compatible with the selected categories.`,
          "Select a compatible subcategory or change the categories."
        );
      }
    }
  }

  validateContentFields(row, changed, issues, catalog);

  const multiChecks: Array<{
    field: BulkEditableField;
    values: string[];
    groupId: string;
    label: string;
  }> = [
    {
      field: "application",
      values: product.application ?? [],
      groupId: "applications",
      label: BULK_FIELD_LABELS.application,
    },
    {
      field: "cultures",
      values: product.cultures ?? [],
      groupId: "cultures",
      label: BULK_FIELD_LABELS.cultures,
    },
    {
      field: "certifications",
      values: product.certifications ?? [],
      groupId: "certifications",
      label: BULK_FIELD_LABELS.certifications,
    },
  ];

  for (const check of multiChecks) {
    if (!changed.has(check.field)) continue;
    const allowed = optionIdsForGroup(catalog, check.groupId);
    const invalid = check.values.filter((id) => id && !allowed.has(id));
    if (invalid.length > 0) {
      pushIssue(
        issues,
        row,
        check.field,
        "blocked",
        `${check.label} contains invalid option(s): ${invalid.join(", ")}.`,
        `Select existing ${check.label.toLowerCase()} options from the catalog.`
      );
    }
  }

  if (changed.has("countryOfOrigin") && product.countryOfOrigin) {
    const allowed = optionIdsForGroup(catalog, "countriesOfOrigin");
    if (!allowed.has(product.countryOfOrigin)) {
      pushIssue(
        issues,
        row,
        "countryOfOrigin",
        "blocked",
        `Country of manufacture "${product.countryOfOrigin}" is not valid.`,
        "Select an existing country of manufacture option."
      );
    }
  }

  if (changed.has("enabledCountries")) {
    const map = product.enabledCountries ?? product.availability ?? {};
    const validCodes = new Set(catalog.countries.map((country) => country.code));
    const invalid = Object.keys(map).filter((code) => map[code] && !validCodes.has(code));
    if (invalid.length > 0) {
      pushIssue(
        issues,
        row,
        "enabledCountries",
        "blocked",
        `Market availability contains invalid country code(s): ${invalid.join(", ")}.`,
        "Use valid market country codes from the catalog (e.g. BR;US)."
      );
    }
  }

  for (const priceField of ["priceUsd", "priceBrl", "priceEur"] as const) {
    if (!changed.has(priceField)) continue;
    const raw =
      priceField === "priceUsd"
        ? product.prices?.USD
        : priceField === "priceBrl"
          ? product.prices?.BRL
          : product.prices?.EUR;
    if (raw === undefined || raw === null) continue;
    if (!Number.isFinite(Number(raw)) || Number(raw) < 0) {
      pushIssue(
        issues,
        row,
        priceField,
        "blocked",
        `${BULK_FIELD_LABELS[priceField]} must be a non-negative number.`,
        "Enter a valid price or leave empty."
      );
    }
  }

  if (changed.has("defaultColor") && product.defaultColor) {
    if (!/^#[0-9A-Fa-f]{6}$/.test(product.defaultColor)) {
      pushIssue(
        issues,
        row,
        "defaultColor",
        "blocked",
        "Default color must be a hex value (e.g. #4DAF4E).",
        "Use a 6-digit hex color."
      );
    }
  }

  if (changed.has("status") && product.status === "published") {
    if (!product.sku?.trim()) {
      pushIssue(
        issues,
        row,
        "status",
        "blocked",
        "Available in Shop requires a SKU.",
        "Set a SKU before enabling Shop availability."
      );
    }
    if (!hasAnyName(product)) {
      pushIssue(
        issues,
        row,
        "status",
        "blocked",
        "Available in Shop requires a product name in at least one language.",
        "Add a product name before enabling Shop availability."
      );
    }
    const taxonomy = normalizeTaxonomy(product);
    if (!product.categoryId || !product.subcategoryId) {
      pushIssue(
        issues,
        row,
        "status",
        "blocked",
        "Available in Shop requires Category and Subcategory.",
        "Fill Category and Subcategory before enabling Shop."
      );
    } else if (
      !taxonomy.subcategoryIds.every((sub) =>
        taxonomy.categoryIds.some((cat) => subcategoryBelongsToCategory(catalog, cat, sub))
      )
    ) {
      pushIssue(
        issues,
        row,
        "status",
        "blocked",
        "Available in Shop requires a subcategory compatible with the selected category.",
        "Fix the category/subcategory pair before enabling Shop."
      );
    }

    if (!hasAnyMarket(product)) {
      pushIssue(
        issues,
        row,
        "enabledCountries",
        "warning",
        "No markets are enabled — the product will not appear for any country in the Shop.",
        "Enable at least one market, or leave Shop off until markets are configured."
      );
    }
    if (product.saleMode !== "quote" && !hasAnyPrice(product)) {
      pushIssue(
        issues,
        row,
        "status",
        "warning",
        "No positive prices are set — the product may be hidden by Shop business rules.",
        "Add prices in the product editor if the product should be purchasable/quotable."
      );
    }
  }

  if (
    changed.has("saleMode") &&
    !changed.has("status") &&
    product.saleMode !== "quote" &&
    product.status === "published" &&
    hasAnyMarket(product) &&
    !hasAnyPrice(product)
  ) {
    pushIssue(
      issues,
      row,
      "saleMode",
      "warning",
      "In-stock products need at least one positive price to appear in the Shop.",
      "Add a price, or keep the product On request (RFQ)."
    );
  }

  return issues;
}

function validateContentFields(
  row: BulkWorkspaceRow,
  changed: Set<BulkEditableField>,
  issues: BulkValidationIssue[],
  catalog: BulkUpdateCatalog
) {
  const product = row.pending;
  for (const field of Object.keys(BULK_TEXT_FIELDS) as BulkTextField[]) {
    if (!changed.has(field) || BULK_TEXT_FIELDS[field][0] !== "description") continue;
    const html = bulkTextValue(product, field);
    try {
      validateProductDescriptionHtml(html, BULK_FIELD_LABELS[field]);
    } catch (error) {
      pushIssue(
        issues,
        row,
        field,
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
        field,
        "warning",
        `${BULK_FIELD_LABELS[field]} contains HTML that is not allowed; it will be stripped when saved.`,
        "Use only basic formatting (paragraphs, headings, lists, links, images)."
      );
    }
  }

  if (changed.has("relatedProductIds")) {
    const ids = product.relatedProductIds ?? [];
    const refs = catalog.productRefs;
    const previous = new Set(row.original.relatedProductIds ?? []);
    const unknown = refs ? ids.filter((id) => !refs.idToSku.has(id) && !previous.has(id)) : [];
    if (ids.length > MAX_MANUAL_RELATED_PRODUCTS) {
      pushIssue(
        issues,
        row,
        "relatedProductIds",
        "blocked",
        `At most ${MAX_MANUAL_RELATED_PRODUCTS} related products can be chosen by hand.`,
        "Remove some related SKUs."
      );
    } else if (unknown.length > 0) {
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

  if (changed.has("videos")) {
    const error = validateProductVideos(product.videos ?? []);
    if (error) {
      pushIssue(
        issues,
        row,
        "videos",
        "blocked",
        error,
        "Use YouTube/Vimeo links or https:// video files from the media library."
      );
    }
  }

  if (changed.has("logistics")) {
    const error = validateLogistics(product.logistics);
    if (error) pushIssue(issues, row, "logistics", "blocked", error, "Fix the logistics values.");
  }

  if (
    changed.has("defaultSwatchLabel") &&
    (product.defaultSwatchLabel ?? "").trim() !== "" &&
    !isValidVariationLabel(product.defaultSwatchLabel)
  ) {
    pushIssue(
      issues,
      row,
      "defaultSwatchLabel",
      "blocked",
      "Default variation label must be 1–2 letters or digits.",
      "Use e.g. S, M or 10."
    );
  }
}

const HEX = /^#[0-9A-Fa-f]{6}$/;

function validateVariantRow(
  row: BulkWorkspaceRow,
  catalog: BulkUpdateCatalog,
  batchOwners: Map<string, Set<string>>
): BulkValidationIssue[] {
  const issues: BulkValidationIssue[] = [];
  const changed = new Set(
    getChangedFields(row.original, row.pending, {
      kind: "variant",
      variantId: row.variantId,
    })
  );
  if (changed.size === 0) return issues;

  const variant = (row.pending.colorVariants ?? []).find(
    (item) => item.id === row.variantId
  );
  if (!variant) {
    pushIssue(
      issues,
      row,
      "product",
      "blocked",
      "Color variant is missing from the product.",
      "Remove this row and re-add the product group."
    );
    return issues;
  }

  if (changed.has("variantSku")) {
    const sku = (variant.sku ?? "").trim();
    const key = sku.toLowerCase();
    if (!sku) {
      pushIssue(issues, row, "variantSku", "blocked", "Color SKU is required.", "Enter a unique SKU for this color.");
    } else {
      const siblings = (row.pending.colorVariants ?? []).filter(
        (item) => item.id !== variant.id && (item.sku ?? "").trim().toLowerCase() === key
      );
      const owner = catalog.skuOwners?.get(key);
      if (siblings.length > 0 || (row.pending.sku ?? "").trim().toLowerCase() === key) {
        pushIssue(
          issues,
          row,
          "variantSku",
          "blocked",
          `SKU "${sku}" is already used in this product.`,
          "Use a SKU that is unique within the product."
        );
      } else if (owner && owner !== row.productId) {
        pushIssue(
          issues,
          row,
          "variantSku",
          "blocked",
          `SKU "${sku}" already belongs to product "${owner}".`,
          "Use a SKU that no other product uses."
        );
      } else if ((batchOwners.get(key)?.size ?? 0) > 1) {
        pushIssue(
          issues,
          row,
          "variantSku",
          "blocked",
          `SKU "${sku}" is used by more than one product in this batch.`,
          "Make each SKU unique across the batch."
        );
      }
    }
  }

  if (changed.has("variantColor") && !HEX.test(variant.color ?? "")) {
    pushIssue(
      issues,
      row,
      "variantColor",
      "blocked",
      "Color must be a hex value (e.g. #4DAF4E).",
      "Use a 6-digit hex color."
    );
  }

  if (changed.has("variantNameEn") && !(variant.nameI18n?.en ?? variant.name ?? "").trim()) {
    pushIssue(
      issues,
      row,
      "variantNameEn",
      "blocked",
      "Color name (English) is required.",
      "Enter the English color name."
    );
  }

  if (changed.has("variantImage")) {
    const image = (variant.image ?? "").trim();
    const problem = image
      ? imageUrlProblem(image)
      : "Color image is required.";
    if (problem) {
      pushIssue(
        issues,
        row,
        "variantImage",
        "blocked",
        problem,
        "Use an https:// link, a /path, or pick from the media library."
      );
    } else if (!isAllowlistedImageSrc(image)) {
      pushIssue(
        issues,
        row,
        "variantImage",
        "warning",
        "Image host is not in the storefront allowlist, so it will not be optimized.",
        "Upload the image to the media library, or import it from a URL."
      );
    }
  }

  if (changed.has("variantSortOrder")) {
    const order = Number(variant.sortOrder);
    if (!Number.isInteger(order) || order < 0) {
      pushIssue(
        issues,
        row,
        "variantSortOrder",
        "blocked",
        "Sort order must be an integer of 0 or more.",
        "Enter 0, 1, 2…"
      );
    }
  }

  if (changed.has("variantSwatchLabel") || changed.has("variantSwatchType")) {
    const label = variant.swatchLabel ?? "";
    if (variant.swatchType === "label" && !isValidVariationLabel(label)) {
      pushIssue(
        issues,
        row,
        "variantSwatchLabel",
        "blocked",
        "Variation needs a label of 1–2 letters or digits.",
        "Fill swatch_label (e.g. S, M, 10), or set swatch_type to color."
      );
    } else if (label.trim() !== "" && !isValidVariationLabel(label)) {
      pushIssue(
        issues,
        row,
        "variantSwatchLabel",
        "blocked",
        "Swatch label must be 1–2 letters or digits.",
        "Use e.g. S, M or 10."
      );
    }
  }

  if (changed.has("variantMoq")) {
    const moq = Number(variant.moq);
    if (!Number.isFinite(moq) || moq < 1 || !Number.isInteger(moq)) {
      pushIssue(
        issues,
        row,
        "variantMoq",
        "blocked",
        "Color MOQ must be an integer ≥ 1.",
        "Enter a valid MOQ for this color."
      );
    }
  }

  for (const priceField of [
    "variantPriceUsd",
    "variantPriceBrl",
    "variantPriceEur",
  ] as const) {
    if (!changed.has(priceField)) continue;
    const raw =
      priceField === "variantPriceUsd"
        ? variant.prices?.USD
        : priceField === "variantPriceBrl"
          ? variant.prices?.BRL
          : variant.prices?.EUR;
    if (raw === undefined || raw === null) continue;
    if (!Number.isFinite(Number(raw)) || Number(raw) < 0) {
      pushIssue(
        issues,
        row,
        priceField,
        "blocked",
        `${BULK_FIELD_LABELS[priceField]} must be a non-negative number.`,
        "Enter a valid price or leave empty (falls back to base price)."
      );
    }
  }

  return issues;
}

export function validateBulkUpdate(
  rows: BulkWorkspaceRow[],
  catalog: BulkUpdateCatalog,
  options: { skipColorVariantCheck?: boolean } = {}
): BulkValidationIssue[] {
  const issues: BulkValidationIssue[] = [];
  const seenProducts = new Set<string>();

  // Every SKU claimed by the batch's pending documents (one entry per product).
  const batchOwners = new Map<string, Set<string>>();
  const claimed = new Set<string>();
  for (const row of rows) {
    if (claimed.has(row.productId)) continue;
    claimed.add(row.productId);
    const skus = [row.pending.sku, ...(row.pending.colorVariants ?? []).map((v) => v.sku)];
    for (const raw of skus) {
      const key = (raw ?? "").trim().toLowerCase();
      if (!key) continue;
      const set = batchOwners.get(key) ?? new Set<string>();
      set.add(row.productId);
      batchOwners.set(key, set);
    }
  }

  for (const row of rows) {
    if (row.kind === "parent") {
      // A patch URL that failed parsing creates no entry, so report it even when nothing else changed.
      const invalidVideoUrls = getInvalidVideoUrls(row.pending);
      if (invalidVideoUrls.length > 0) {
        pushIssue(
          issues,
          row,
          "videos",
          "blocked",
          `Invalid video URL: ${invalidVideoUrls.join(", ")}.`,
          "Use YouTube/Vimeo links or https:// video files from the media library."
        );
      }
      if (getChangedFields(row.original, row.pending, { kind: "parent" }).length > 0) {
        issues.push(...validateParentRow(row, catalog));
      }
    } else if (
      getChangedFields(row.original, row.pending, {
        kind: "variant",
        variantId: row.variantId,
      }).length > 0
    ) {
      issues.push(...validateVariantRow(row, catalog, batchOwners));
    }

    if (
      !options.skipColorVariantCheck &&
      !seenProducts.has(row.productId) &&
      productHasPendingChanges(row.original, row.pending)) {
      seenProducts.add(row.productId);
      const variantError = validateColorVariants(row.pending.colorVariants, {
        defaultColor: row.pending.defaultColor,
        defaultColorName: row.pending.defaultColorName,
        defaultSwatchLabel: row.pending.defaultSwatchLabel,
      });
      if (variantError && (row.pending.colorVariants?.length ?? 0) > 0) {
        issues.push({
          productId: row.productId,
          sku: row.pending.sku || row.original.sku,
          field: "colorVariants",
          currentValue: "",
          requestedValue: "",
          status: "blocked",
          message: variantError,
          suggestedAction: "Fix color variant data before applying.",
        });
      }
    }
  }

  return issues;
}

/**
 * Union of client and server issues. The key includes `variantId`, so the same field and
 * message on two color rows of one product stay as two issues.
 */
export function mergeIssues(...lists: BulkValidationIssue[][]): BulkValidationIssue[] {
  const byKey = new Map<string, BulkValidationIssue>();
  for (const issue of lists.flat()) {
    byKey.set(
      `${issue.productId}:${issue.variantId ?? ""}:${issue.field}:${issue.message}`,
      issue
    );
  }
  return Array.from(byKey.values());
}

export function summarizeValidation(issues: BulkValidationIssue[]) {
  const blockedCount = issues.filter((issue) => issue.status === "blocked").length;
  const warningCount = issues.filter((issue) => issue.status === "warning").length;
  const validFieldChangeCount = issues.filter((issue) => issue.status === "valid").length;
  return { blockedCount, warningCount, validFieldChangeCount };
}

/**
 * Issues for one product. Pass `variantId` to scope to one color row
 * (`null` = parent-level only); omit it to get every issue of the product.
 */
export function issuesForProduct(
  issues: BulkValidationIssue[],
  productId: string,
  field?: BulkEditableField | "product" | "colorVariants",
  variantId?: string | null
): BulkValidationIssue[] {
  return issues.filter(
    (issue) =>
      issue.productId === productId &&
      (field === undefined || issue.field === field) &&
      (variantId === undefined || (issue.variantId ?? null) === variantId)
  );
}

export function buildRowsFromUpdates(
  productsById: Map<string, CmsProduct>,
  updates: Array<{ id: string; patch: BulkProductPatch }>
): BulkWorkspaceRow[] {
  const rows: BulkWorkspaceRow[] = [];
  for (const update of updates) {
    const original = productsById.get(update.id);
    if (!original) continue;
    const pending = applyPatchToProduct(original, update.patch);
    const group = createWorkspaceGroup(original).map((row) => ({
      ...row,
      pending,
      changedFields: getChangedFields(row.original, pending, {
        kind: row.kind,
        variantId: row.variantId,
      }),
    }));
    rows.push(...group);
  }
  return rows;
}
