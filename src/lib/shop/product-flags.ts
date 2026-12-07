import { addProductTag, removeProductTag } from "@/lib/shop/product-tags";
import type { ShopProduct } from "@/lib/shop/types";

/**
 * Manual storefront flags live in `tags` as reserved values, so no schema
 * change is needed. The admin exposes them as toggles; the storefront reads
 * them through the helpers below (never via raw tag matching).
 */
export const OFFER_TAG = "oboya:offer";
export const NEW_TAG = "oboya:new";
export const RESERVED_PRODUCT_TAGS = [OFFER_TAG, NEW_TAG] as const;
/** Namespace prefix of every reserved tag; keyword input may not start with it. */
export const RESERVED_TAG_PREFIX = "oboya:";
export type ProductFlag = (typeof RESERVED_PRODUCT_TAGS)[number];

type Tagged = Pick<ShopProduct, "tags">;

export function hasProductFlag(product: Tagged, flag: ProductFlag): boolean {
  return (product.tags ?? []).some((tag) => tag.trim().toLowerCase() === flag);
}

export function isOfferProduct(product: Tagged): boolean {
  return hasProductFlag(product, OFFER_TAG);
}

export function isNewProduct(product: Tagged): boolean {
  return hasProductFlag(product, NEW_TAG);
}

/** Returns a new tag list with the flag added or removed. */
export function setProductFlag(tags: string[], flag: ProductFlag, on: boolean): string[] {
  return on ? addProductTag(tags ?? [], flag) : removeProductTag(tags ?? [], flag);
}

/** Tags without the reserved flags (for SEO keyword lists). */
export function visibleProductTags(tags: string[]): string[] {
  return (tags ?? []).filter(
    (tag) => !(RESERVED_PRODUCT_TAGS as readonly string[]).includes(tag.trim().toLowerCase())
  );
}
