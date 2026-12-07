"use client";

import Image from "next/image";
import { useMemo } from "react";
import { ChevronRight, MessageSquareQuote, Star } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { CategoryIcon } from "@/components/shop/CategoryIcon";
import { useMarketProducts } from "@/components/shop/home/useHomeProducts";
import { TITLE_CLASS } from "@/components/ui/typography";
import { useShop } from "@/contexts/ShopContext";
import { categoriesWithProducts, categoryCoverImage } from "@/lib/shop/category-media";
import { entityPublicKey } from "@/lib/shop/filter-groups";
import { needsUnoptimized } from "@/lib/shop/image-host";
import { pickLocalizedLabel } from "@/lib/shop/localized-label";

const FOCUS =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oboya-green";

export function CategoryGrid() {
  const t = useTranslations("shop");
  const locale = useLocale();
  const { categories } = useShop();
  const products = useMarketProducts();
  const cards = useMemo(
    () =>
      categoriesWithProducts(categories, products).map((category) => ({
        category,
        cover: categoryCoverImage(category.id, products),
      })),
    [categories, products]
  );

  if (cards.length === 0) return null;

  return (
    <section aria-labelledby="home-categories-title">
      <h2 id="home-categories-title" className={`${TITLE_CLASS} mb-4 sm:mb-5`}>
        {t("home.shopByCategory")}
      </h2>
      <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-5">
        {cards.map(({ category, cover }) => {
          const name = pickLocalizedLabel(locale, category.name, category.nameI18n);
          const hint = category.subcategories
            .slice(0, 3)
            .map((s) => pickLocalizedLabel(locale, s.name, s.nameI18n))
            .join(" · ");
          return (
            <li key={category.id}>
              <Link
                href={`/shop?category=${encodeURIComponent(entityPublicKey(category))}`}
                className={`group flex h-full flex-col overflow-hidden rounded-xl border border-border bg-white transition-shadow hover:shadow-md ${FOCUS}`}
              >
                <div className="relative aspect-[4/3] bg-oboya-soft-white">
                  {cover ? (
                    <Image
                      src={cover}
                      alt=""
                      fill
                      sizes="(max-width: 768px) 50vw, (max-width: 1280px) 33vw, 20vw"
                      className="object-contain p-3"
                      unoptimized={needsUnoptimized(cover)}
                    />
                  ) : (
                    <div className="flex size-full items-center justify-center text-oboya-blue/60">
                      <CategoryIcon category={category} className="size-12" />
                    </div>
                  )}
                </div>
                <div className="flex flex-1 flex-col gap-1 p-2.5 sm:p-3">
                  <h3 className="flex items-start justify-between gap-1 text-sm leading-snug font-semibold break-words text-oboya-blue-dark [hyphens:auto] sm:text-base">
                    <span className="min-w-0">{name}</span>
                    <ChevronRight
                      className="mt-0.5 size-4 shrink-0 text-oboya-blue transition-transform group-hover:translate-x-0.5 sm:hidden"
                      aria-hidden
                    />
                  </h3>
                  {hint ? (
                    <p className="line-clamp-2 text-xs leading-snug text-muted-foreground">{hint}</p>
                  ) : null}
                  <span className="mt-auto hidden min-h-11 items-center gap-1 pt-1 text-sm font-medium text-oboya-blue sm:inline-flex">
                    {t("home.shopCategory", { category: name })}
                    <ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
                  </span>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
      <ul className="mt-3 grid grid-cols-2 gap-3 sm:mt-4 sm:gap-4">
        <li>
          <Link
            href="#best-sellers"
            className={`flex h-full min-h-24 flex-col justify-between gap-3 rounded-xl bg-oboya-blue-dark p-3.5 text-white transition-opacity hover:opacity-95 sm:flex-row sm:items-center sm:justify-start sm:p-4 ${FOCUS}`}
          >
            <Star className="size-7 shrink-0 text-oboya-yellow-light sm:size-8" aria-hidden />
            <span className="min-w-0">
              <span className="block text-sm leading-snug font-semibold sm:text-base">{t("home.bestSellers")}</span>
              <span className="mt-1 block text-xs text-white/80">{t("home.bestSellersHint")}</span>
            </span>
          </Link>
        </li>
        <li>
          <Link
            href="/shop?available=quote"
            className={`flex h-full min-h-24 flex-col justify-between gap-3 rounded-xl bg-oboya-green p-3.5 text-white transition-opacity hover:opacity-95 sm:flex-row sm:items-center sm:justify-start sm:p-4 ${FOCUS}`}
          >
            <MessageSquareQuote className="size-7 shrink-0 sm:size-8" aria-hidden />
            <span className="min-w-0">
              <span className="block text-sm leading-snug font-semibold sm:text-base">{t("home.askForQuotation")}</span>
              <span className="mt-1 block text-xs text-white/90">{t("home.askForQuotationHint")}</span>
            </span>
          </Link>
        </li>
      </ul>
    </section>
  );
}
