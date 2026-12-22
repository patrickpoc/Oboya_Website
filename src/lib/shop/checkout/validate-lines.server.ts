import "server-only";

import { readProducts } from "@/lib/cms/server/products.server";
import { clampQuantity, getProductMoq, MAX_QUANTITY, SAMPLE_MAX_QUANTITY } from "@/lib/shop/quantity";
import {
  getActiveVariant,
  getVariantDisplayName,
  hasColorVariants,
  resolveVariantImage,
  resolveVariantPrice,
  resolveVariantSku,
  sortedColorVariants,
} from "@/lib/shop/color-variants";
import { getEffectiveSaleMode } from "@/lib/shop/sale-mode";
import type { SaleMode } from "@/lib/shop/types";

export type ValidatedLine = {
  productId: string;
  variantId: string | null;
  variantName: string | null;
  variantColor: string | null;
  image: string;
  sku: string;
  name: string;
  quantity: number;
  sample: boolean;
  saleMode: SaleMode;
  unitPrice: number | null;
  lineTotal: number | null;
};

export type ValidateLinesResult =
  | { ok: true; lines: ValidatedLine[] }
  | { ok: false; status: 400; error: LineErrorCode; sku?: string };

/** Stable machine codes; the client maps each to localized copy. */
export type LineErrorCode =
  | "product_unavailable"
  | "no_price"
  | "duplicate_sample"
  | "below_moq"
  | "sample_too_large"
  | "qty_too_large"
  | "qty_exceeds_stock";

function asString(value: unknown): string {
  return String(value ?? "").trim();
}

/**
 * Re-prices cart lines against the live catalogue. Only productId/variantId/quantity/sample are read from the client.
 * Shared by the RFQ and payment routes. Throws CmsReadError when the catalogue cannot be read.
 */
export async function validateLines(input: {
  items: unknown[];
  countryCode: string;
  currency: string;
  source: string;
}): Promise<ValidateLinesResult> {
  const { items, countryCode, currency } = input;
  const products = await readProducts({
    includeDeleted: false,
    fields: "list",
    skipPurge: true,
    source: input.source,
  });
  const published = new Map(
    products
      .filter((product) => product.status === "published" && !product.deletedAt)
      .map((product) => [product.id, product])
  );

  const lines: ValidatedLine[] = [];
  const fail = (error: LineErrorCode, sku?: string): ValidateLinesResult => ({ ok: false, status: 400, error, sku });

  const sampleKeys = new Set<string>();
  for (const rawItem of items) {
    const item = (rawItem ?? {}) as Record<string, unknown>;
    const productId = asString(item.productId);
    const product = published.get(productId);
    if (!product) return fail("product_unavailable", productId);

    const enabledMap = product.enabledCountries ?? product.availability;
    if (!enabledMap[countryCode]) return fail("product_unavailable", product.sku);

    const variantId = asString(item.variantId) || null;
    const variant = variantId
      ? sortedColorVariants(product).find((entry) => entry.id === variantId) ?? null
      : null;
    if (variantId && !variant) return fail("product_unavailable", product.sku);

    const displayVariant =
      variant ?? (hasColorVariants(product) ? getActiveVariant(product, null) : null);
    const variantName = displayVariant ? getVariantDisplayName(displayVariant, "en") : null;

    // Mode is decided from the stored product; client-sent price/mode is ignored.
    const saleMode = getEffectiveSaleMode(product);
    const isQuoteLine = saleMode === "quote";
    const resolvedPrice = isQuoteLine ? 0 : resolveVariantPrice(product, variant, currency);
    if (!isQuoteLine && resolvedPrice <= 0) {
      return fail("no_price", product.sku);
    }
    const sample = item.sample === true;
    if (sample) {
      const key = `${product.id}::${displayVariant?.id ?? ""}`;
      if (sampleKeys.has(key)) return fail("duplicate_sample", product.sku);
      sampleKeys.add(key);
    }
    // Samples are free and never priced or counted in totals.
    const unitPrice = isQuoteLine || sample ? null : resolvedPrice;

    // Samples ignore MOQ and stock-based pricing limits but are capped small.
    const moq = sample ? 1 : getProductMoq(product, variantId);
    const requestedQty = Number(item.quantity);
    const quantity = clampQuantity(requestedQty, moq);
    if (!Number.isFinite(requestedQty) || requestedQty < moq) {
      return fail("below_moq", product.sku);
    }
    if (sample && quantity > SAMPLE_MAX_QUANTITY) return fail("sample_too_large", product.sku);
    if (quantity > MAX_QUANTITY) return fail("qty_too_large", product.sku);
    if (
      !isQuoteLine &&
      !product.unlimitedStock &&
      product.stockQuantity != null &&
      quantity > product.stockQuantity
    ) {
      return fail("qty_exceeds_stock", product.sku);
    }

    const name = product.name?.en || product.name?.["pt-BR"] || product.sku;

    lines.push({
      productId: product.id,
      variantId,
      variantName: hasColorVariants(product) ? variantName : null,
      variantColor: displayVariant?.color ?? null,
      image: resolveVariantImage(product, displayVariant),
      sku: resolveVariantSku(product, displayVariant),
      name: hasColorVariants(product) && variantName ? `${name} (${variantName})` : name,
      quantity,
      sample,
      saleMode,
      unitPrice,
      lineTotal: unitPrice === null ? null : unitPrice * quantity,
    });
  }
  return { ok: true, lines };
}
