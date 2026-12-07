"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { ProductCardCarousel } from "@/components/shop/home/ProductCardCarousel";
import { useShop } from "@/contexts/ShopContext";
import { useRecentlyViewed } from "@/lib/shop/recently-viewed";
import type { ShopProduct } from "@/lib/shop/types";

export function useRecentlyViewedProducts(): { products: ShopProduct[]; clear: () => void } {
  const { ids, clear } = useRecentlyViewed();
  const { getProductById } = useShop();
  const products = useMemo(
    () => ids.map((id) => getProductById(id)).filter((p): p is ShopProduct => Boolean(p)),
    [ids, getProductById]
  );
  return { products, clear };
}

export function RecentlyViewed({
  excludeId,
  headingClassName,
}: {
  excludeId?: string;
  headingClassName?: string;
}) {
  const t = useTranslations("shop");
  const { products: all, clear } = useRecentlyViewedProducts();
  const products = useMemo(() => all.filter((p) => p.id !== excludeId), [all, excludeId]);
  if (products.length === 0) return null;
  return (
    <ProductCardCarousel
      id="recently-viewed"
      title={t("home.recentlyViewed")}
      headingClassName={headingClassName}
      products={products}
      action={
        <button
          type="button"
          onClick={clear}
          className="inline-flex min-h-11 items-center text-sm text-muted-foreground hover:text-oboya-blue-dark hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oboya-green"
        >
          {t("home.clearHistory")}
        </button>
      }
    />
  );
}
