import type { CmsProduct } from "@/lib/cms/repositories/product-repository";

/** Live (not trashed) products by SKU and id, for resolving related SKUs in sheets and tables. */
export type ProductRefs = {
  /** Lowercased parent SKU or id -> product id. */
  skuToId: Map<string, string>;
  /** Product id -> parent SKU (falls back to the id). */
  idToSku: Map<string, string>;
};

export function buildProductRefs(products: CmsProduct[]): ProductRefs {
  const skuToId = new Map<string, string>();
  const idToSku = new Map<string, string>();
  for (const product of products) {
    if (product.deletedAt) continue;
    idToSku.set(product.id, product.sku?.trim() || product.id);
    for (const raw of [product.sku, product.id]) {
      const key = (raw ?? "").trim().toLowerCase();
      if (key && !skuToId.has(key)) skuToId.set(key, product.id);
    }
  }
  return { skuToId, idToSku };
}

/** Cells hold lists separated by `;` (a `|` is accepted too, as in older sheets). */
export function splitList(value: string): string[] {
  return value
    .split(/[;|]/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export function resolveRelatedSkus(
  raw: string,
  refs: ProductRefs,
  selfId?: string
): { ids: string[]; unknown: string[] } {
  const ids: string[] = [];
  const unknown: string[] = [];
  for (const sku of splitList(raw)) {
    const id = refs.skuToId.get(sku.toLowerCase());
    if (!id) unknown.push(sku);
    else if (id !== selfId && !ids.includes(id)) ids.push(id);
  }
  return { ids, unknown };
}

export function relatedIdsToSkus(ids: string[] | undefined, refs?: ProductRefs): string[] {
  return (ids ?? []).map((id) => refs?.idToSku.get(id) ?? id);
}
