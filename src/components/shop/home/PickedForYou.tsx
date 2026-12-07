"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useMarketProducts } from "@/components/shop/home/useHomeProducts";
import { ProductCardCarousel } from "@/components/shop/home/ProductCardCarousel";
import { useRecentlyViewedProducts } from "@/components/shop/home/RecentlyViewed";
import { useShop } from "@/contexts/ShopContext";
import { compareBoostDesc } from "@/lib/shop/boost";
import { rankCategoriesByProducts } from "@/lib/shop/category-media";
import { pickLocalizedLabel } from "@/lib/shop/localized-label";
import { productInCategory } from "@/lib/shop/product-taxonomy";
import { cn } from "@/lib/utils";

const CHIP =
  "inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oboya-green";

export function PickedForYou() {
  const t = useTranslations("shop");
  const locale = useLocale();
  const { categories } = useShop();
  const market = useMarketProducts();
  const { products: viewed } = useRecentlyViewedProducts();
  const [active, setActive] = useState<string | null>(null);

  const topIds = useMemo(
    () =>
      rankCategoriesByProducts(viewed)
        .filter((id) => categories.some((c) => c.id === id))
        .slice(0, 4),
    [viewed, categories]
  );
  const topCategories = topIds.map((id) => categories.find((c) => c.id === id)!);
  const selected = active && topIds.includes(active) ? active : null;

  const picks = useMemo(() => {
    const seen = new Set(viewed.map((p) => p.id));
    const scope = selected ? [selected] : topIds;
    return market
      .filter((p) => !seen.has(p.id) && scope.some((id) => productInCategory(p, id)))
      .sort((a, b) => compareBoostDesc(a, b) || a.id.localeCompare(b.id))
      .slice(0, 8);
  }, [market, viewed, topIds, selected]);

  if (viewed.length === 0 || topCategories.length === 0) return null;

  const names = topCategories
    .slice(0, 2)
    .map((c) => pickLocalizedLabel(locale, c.name, c.nameI18n))
    .join(", ");

  return (
    <ProductCardCarousel
      id="picked-for-you"
      title={t("home.pickedForYou")}
      hint={t("home.pickedForYouHint", { categories: names })}
      products={picks}
      belowHeader={
      <div
        role="group"
        aria-label={t("home.pickedForYou")}
        className="-mx-[var(--container-padding)] mb-4 flex gap-2 overflow-x-auto px-[var(--container-padding)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:mx-0 lg:px-0"
      >
        <button
          type="button"
          aria-pressed={selected === null}
          onClick={() => setActive(null)}
          className={cn(
            CHIP,
            selected === null
              ? "border-oboya-blue-dark bg-oboya-blue-dark text-white"
              : "border-border bg-white text-oboya-blue-dark hover:bg-oboya-soft-white"
          )}
        >
          {t("home.pickedForYouAll")}
        </button>
        {topCategories.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={selected === c.id}
            onClick={() => setActive(c.id)}
            className={cn(
              CHIP,
              selected === c.id
                ? "border-oboya-blue-dark bg-oboya-blue-dark text-white"
                : "border-border bg-white text-oboya-blue-dark hover:bg-oboya-soft-white"
            )}
          >
            {pickLocalizedLabel(locale, c.name, c.nameI18n)}
          </button>
        ))}
      </div>
      }
    />
  );
}
