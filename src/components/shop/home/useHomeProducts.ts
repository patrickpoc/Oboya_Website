"use client";

import { useMemo } from "react";
import { useShop } from "@/contexts/ShopContext";
import { getShopCatalog } from "@/lib/shop/catalog";
import type { ShopProduct } from "@/lib/shop/types";

/** Catalog products available in the selected market (same rule as the shop listing). */
export function useMarketProducts(): ShopProduct[] {
  const { countryCode, catalogReady, filteredProducts } = useShop();
  return useMemo(() => {
    void catalogReady;
    void filteredProducts;
    const all = getShopCatalog().products;
    if (!countryCode) return all;
    return all.filter((p) => Boolean((p.enabledCountries ?? p.availability)[countryCode]));
  }, [countryCode, catalogReady, filteredProducts]);
}
