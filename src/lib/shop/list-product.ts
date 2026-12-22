import type { CmsProduct } from "@/lib/cms/repositories/product-repository";

/** Detail-only fields: fetched per product from `/api/shop/products/[id]`, not in the list bootstrap. */
const DETAIL_ONLY = ["seo", "specs", "documents", "videos", "description"] as const;
const SHORT_MAX = 180;

function truncate(text: string): string {
  if (text.length <= SHORT_MAX) return text;
  const cut = text.slice(0, SHORT_MAX);
  const space = cut.lastIndexOf(" ");
  return `${(space > SHORT_MAX / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/**
 * Catalog list shape: card/cart/filter/related fields only. Keys are omitted (not emptied) so PDP merges keep SSR values;
 * shortDescription is truncated per locale (cards only; quick view/PDP/compare use the full detail value).
 */
export function toListProduct<T extends Partial<CmsProduct>>(product: T): Omit<T, (typeof DETAIL_ONLY)[number]> {
  const copy: Partial<T> = { ...product };
  for (const key of DETAIL_ONLY) delete copy[key];
  if (copy.shortDescription) {
    copy.shortDescription = Object.fromEntries(
      Object.entries(copy.shortDescription).map(([locale, value]) => [locale, typeof value === "string" ? truncate(value) : value])
    ) as CmsProduct["shortDescription"];
  }
  return copy as Omit<T, (typeof DETAIL_ONLY)[number]>;
}
