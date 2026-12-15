import { getEffectiveSaleMode } from "@/lib/shop/sale-mode";
import type { CurrencyCode, ProductColorVariant, ShopProduct } from "@/lib/shop/types";

type PricedProduct = Pick<ShopProduct, "prices" | "saleMode" | "unlimitedStock" | "stockQuantity"> & {
  colorVariants?: Pick<ProductColorVariant, "id" | "prices">[];
};

/** Every positive public price in `currency` across the base product and its variants. */
export function listPublicPrices(product: PricedProduct, currency: CurrencyCode): number[] {
  if (getEffectiveSaleMode(product) === "quote") return [];
  const values = [product.prices?.[currency], ...(product.colorVariants ?? []).map((v) => v.prices?.[currency])];
  return values.filter((v): v is number => typeof v === "number" && v > 0);
}

/** Lowest public price for the "From X" indicative label; null for quote-only or unpriced products. */
export function getIndicativePrice(product: PricedProduct, currency: CurrencyCode): number | null {
  const prices = listPublicPrices(product, currency);
  return prices.length ? Math.min(...prices) : null;
}
