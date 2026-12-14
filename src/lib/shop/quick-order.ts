import type { ShopProduct } from "@/lib/shop/types";
import { getProductMoq, MAX_QUANTITY } from "@/lib/shop/quantity";
import { sortedColorVariants, toCartVariantId } from "@/lib/shop/color-variants";

export const QUICK_ORDER_MAX_LINES = 50;

export interface QuickOrderLine {
  sku: string;
  quantity: number;
}

/** One "SKU, qty" per line; separators: comma, semicolon, tab, space or "x". Quantity defaults to 1. */
export function parseQuickOrder(text: string): QuickOrderLine[] {
  const lines: QuickOrderLine[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const row = raw.trim();
    if (!row) continue;
    const match = row.match(/^(.+?)(?:\s*[,;\t]\s*|\s+x?\s*)(\d+)$/i) ?? row.match(/^(.+)$/);
    if (!match) continue;
    const sku = match[1].trim().replace(/^["']|["']$/g, "");
    if (!sku) continue;
    const qty = match[2] ? Number.parseInt(match[2], 10) : 1;
    lines.push({ sku, quantity: Math.min(MAX_QUANTITY, Math.max(1, qty || 1)) });
    if (lines.length >= QUICK_ORDER_MAX_LINES) break;
  }
  return lines;
}

export interface QuickOrderMatch {
  sku: string;
  productId: string;
  variantId: string | null;
  quantity: number;
  moq: number;
  belowMoq: boolean;
}

export function resolveQuickOrder(
  lines: QuickOrderLine[],
  products: ShopProduct[]
): { matched: QuickOrderMatch[]; unmatched: string[] } {
  const bySku = new Map<string, { product: ShopProduct; variantId: string | null }>();
  for (const product of products) {
    bySku.set(product.sku.toLowerCase(), { product, variantId: null });
    for (const variant of sortedColorVariants(product)) {
      const variantSku = variant.sku?.trim().toLowerCase();
      if (variantSku && !bySku.has(variantSku)) {
        bySku.set(variantSku, { product, variantId: toCartVariantId(variant.id) });
      }
    }
  }
  const matched: QuickOrderMatch[] = [];
  const unmatched: string[] = [];
  for (const line of lines) {
    const hit = bySku.get(line.sku.toLowerCase());
    if (!hit) {
      unmatched.push(line.sku);
      continue;
    }
    const moq = getProductMoq(hit.product, hit.variantId);
    matched.push({
      sku: line.sku,
      productId: hit.product.id,
      variantId: hit.variantId,
      quantity: line.quantity,
      moq,
      belowMoq: line.quantity < moq,
    });
  }
  return { matched, unmatched };
}
