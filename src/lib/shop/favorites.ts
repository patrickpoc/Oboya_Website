"use client";

import { useCallback } from "react";
import { toggleId, useLocalList, type LocalListOptions } from "@/lib/shop/local-list";

export const FAVORITES_KEY = "oboya-shop-favorites";
export const FAVORITES_MAX = 200;
const OPTIONS: LocalListOptions = { key: FAVORITES_KEY, max: FAVORITES_MAX };

/**
 * Browser-only favorites (no account). The list is stored as `{v, ids}` so a
 * future account sync can merge it. Empty on the server.
 */
export function useFavorites() {
  const { ids, set } = useLocalList(OPTIONS);
  const isFavorite = useCallback((productId: string) => ids.includes(productId), [ids]);
  const toggle = useCallback(
    (productId: string) => {
      let added = false;
      set((current) => {
        const result = toggleId(current, productId, FAVORITES_MAX);
        added = result.added;
        return result.ids;
      });
      return added;
    },
    [set]
  );
  const remove = useCallback(
    (productId: string) => set((current) => current.filter((id) => id !== productId)),
    [set]
  );
  const clear = useCallback(() => set([]), [set]);
  return { ids, count: ids.length, isFavorite, toggle, remove, clear } as const;
}
