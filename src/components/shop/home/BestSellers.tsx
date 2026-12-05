"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { useMarketProducts } from "@/components/shop/home/useHomeProducts";
import { ProductCardCarousel } from "@/components/shop/home/ProductCardCarousel";
import { mergeBestSellers } from "@/lib/shop/best-sellers";
import { usePopularProductIds } from "@/lib/shop/use-popular-products";

export function BestSellers() {
  const t = useTranslations("shop");
  const products = useMarketProducts();
  const popularIds = usePopularProductIds();
  const list = useMemo(() => mergeBestSellers(products, popularIds, 12), [products, popularIds]);
  return (
    <ProductCardCarousel
      id="best-sellers"
      title={t("home.bestSellers")}
      hint={t("home.bestSellersHint")}
      products={list}
    />
  );
}
