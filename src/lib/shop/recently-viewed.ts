"use client";

import { useCallback, useEffect } from "react";
import {
  pushFront,
  readLocalList,
  useLocalList,
  writeLocalList,
  type LocalListOptions,
} from "@/lib/shop/local-list";

export const RECENTLY_VIEWED_KEY = "oboya-shop-recent";
export const RECENTLY_VIEWED_MAX = 12;
const OPTIONS: LocalListOptions = { key: RECENTLY_VIEWED_KEY, max: RECENTLY_VIEWED_MAX };

/** Records a product view (most recent first, max 12). Safe without storage. */
export function recordRecentlyViewed(productId: string): void {
  writeLocalList(OPTIONS, pushFront(readLocalList(OPTIONS), productId, RECENTLY_VIEWED_MAX));
}

export function clearRecentlyViewed(): void {
  writeLocalList(OPTIONS, []);
}

/** Ids of recently viewed products, newest first. Empty on the server. */
export function useRecentlyViewed() {
  const { ids, set } = useLocalList(OPTIONS);
  const clear = useCallback(() => set([]), [set]);
  return { ids, clear } as const;
}

/** Call on a product page: records the view once per product id. */
export function useRecordRecentlyViewed(productId: string | null | undefined) {
  useEffect(() => {
    if (!productId) return;
    recordRecentlyViewed(productId);
  }, [productId]);
}
