"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { ProductCardCarousel } from "@/components/shop/home/ProductCardCarousel";
import { useShop } from "@/contexts/ShopContext";
import { getShopCatalog } from "@/lib/shop/catalog";
import { rankCartRelated } from "@/lib/shop/checkout/cart-related";
import type { ShopProduct } from "@/lib/shop/types";

/**
 * "See more products" on the checkout: related products for the whole quote
 * (see rankCartRelated). Renders nothing when nothing relevant is found.
 */
export function CheckoutUpsell() {
  const t = useTranslations("checkout");
  const { catalogReady, countryCode, currency, getLineItems, getProductById } = useShop();

  // Distinct product ids; variants of the same product count once.
  const lineKey = [...new Set(getLineItems().map((item) => item.productId))].join(",");

  const products = useMemo(() => {
    if (!catalogReady || !countryCode || !currency) return [];
    const quoted = lineKey
      .split(",")
      .filter(Boolean)
      .map((id) => getProductById(id))
      .filter((p): p is ShopProduct => Boolean(p));
    return rankCartRelated(quoted, getShopCatalog().products, { countryCode, currency });
  }, [catalogReady, countryCode, currency, getProductById, lineKey]);

  if (products.length === 0) return null;

  return (
    <ProductCardCarousel
      id="checkout-upsell"
      title={t("upsellTitle")}
      hint={t("upsellHint")}
      products={products}
      seeAllHref="/shop"
      seeAllLabel={t("seeAll")}
    />
  );
}
