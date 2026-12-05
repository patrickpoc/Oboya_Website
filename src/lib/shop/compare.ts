"use client";

import { useCallback } from "react";
import { toggleId, useLocalList, type LocalListOptions } from "@/lib/shop/local-list";
import type { ProductSpec, ShopProduct } from "@/lib/shop/types";

export const COMPARE_KEY = "oboya-shop-compare";
export const COMPARE_MAX = 3;
const OPTIONS: LocalListOptions = { key: COMPARE_KEY, max: COMPARE_MAX };

/** Up to 3 products to compare, stored in the browser. Empty on the server. */
export function useCompare() {
  const { ids, set } = useLocalList(OPTIONS);
  const isCompared = useCallback((productId: string) => ids.includes(productId), [ids]);
  /** Returns false when the list is full and the product was not added. */
  const toggle = useCallback(
    (productId: string) => {
      let rejected = false;
      set((current) => {
        const result = toggleId(current, productId, COMPARE_MAX);
        rejected = result.rejected;
        return result.ids;
      });
      return !rejected;
    },
    [set]
  );
  const remove = useCallback(
    (productId: string) => set((current) => current.filter((id) => id !== productId)),
    [set]
  );
  const clear = useCallback(() => set([]), [set]);
  return {
    ids,
    count: ids.length,
    isFull: ids.length >= COMPARE_MAX,
    isCompared,
    toggle,
    remove,
    clear,
  } as const;
}

export interface CompareSpecRow {
  label: string;
  /** One cell per product, in the same order as the input; "" when missing. */
  values: string[];
}

/**
 * Aligns product specs by label (case/whitespace-insensitive) so each row
 * shows the same attribute across products. Row order follows first
 * appearance; labels present in only one product still get a row.
 */
export function alignSpecs(products: Array<Pick<ShopProduct, "specs">>): CompareSpecRow[] {
  const order: string[] = [];
  const labels = new Map<string, string>();
  const byProduct = products.map((product) => {
    const map = new Map<string, string>();
    for (const spec of product.specs ?? []) {
      const key = normalizeLabel(spec);
      if (!key) continue;
      if (!labels.has(key)) {
        labels.set(key, spec.label.trim());
        order.push(key);
      }
      if (!map.has(key)) map.set(key, (spec.value ?? "").trim());
    }
    return map;
  });
  return order.map((key) => ({
    label: labels.get(key) ?? key,
    values: byProduct.map((map) => map.get(key) ?? ""),
  }));
}

function normalizeLabel(spec: ProductSpec): string {
  return (spec.label ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}
