import { getEffectiveSaleMode } from "@/lib/shop/sale-mode";
import { isLogisticsEmpty, normalizeLogistics } from "@/lib/shop/product-logistics";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";

export function toPublicProduct(product: CmsProduct): Omit<CmsProduct, "deletedAt" | "purgeAt"> {
  const { deletedAt: _deletedAt, purgeAt: _purgeAt, logistics, ...base } = product;
  // Logistics is exposed only when filled (all of its fields are customer-facing specs).
  const rest = isLogisticsEmpty(logistics) ? base : { ...base, logistics: normalizeLogistics(logistics) };
  if (getEffectiveSaleMode(rest) !== "quote") return rest;
  // Quote products are "price on request": never expose stored prices publicly.
  return {
    ...rest,
    prices: {},
    colorVariants: rest.colorVariants?.map((variant) => ({ ...variant, prices: {} })),
  };
}
