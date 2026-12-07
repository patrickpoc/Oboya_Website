"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { useMarketProducts } from "@/components/shop/home/useHomeProducts";
import { ProductCardCarousel } from "@/components/shop/home/ProductCardCarousel";
import { isOfferProduct } from "@/lib/shop/product-flags";

export function OffersStrip() {
  const t = useTranslations("shop");
  const products = useMarketProducts();
  const offers = useMemo(() => products.filter(isOfferProduct).slice(0, 8), [products]);
  return (
    <ProductCardCarousel
      id="offers"
      title={t("home.offers")}
      hint={t("home.offersHint")}
      products={offers}
      seeAllHref="/shop?offer=1"
      seeAllLabel={t("home.showAllOffers")}
    />
  );
}
