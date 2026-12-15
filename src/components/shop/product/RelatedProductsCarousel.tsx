"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { motion } from "framer-motion";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { ProductCard } from "@/components/shop/catalog/ProductCard";
import { useShop } from "@/contexts/ShopContext";
import { useHorizontalCarousel } from "@/hooks/useHorizontalCarousel";
import { getShopCatalog } from "@/lib/shop/catalog";
import {
  DEFAULT_RELATED_LIMIT,
  resolveRelatedProducts,
} from "@/lib/shop/related-products";
import type { ShopProduct } from "@/lib/shop/types";
import { cn } from "@/lib/utils";

const GAP = 16;
/** Matches the viewport's px-4 so card shadows are not clipped by overflow-hidden. */
const SHADOW_BLEED = 16;

function cardsPerView(width: number) {
  if (width < 640) return 1.6;
  if (width < 1024) return 2.4;
  if (width < 1280) return 3.2;
  return 4.2;
}

interface RelatedProductsCarouselProps {
  product: ShopProduct;
  limit?: number;
  /** Inside the PDP tabs: no own border/margin; shows the heading and the category link. */
  embedded?: boolean;
  categoryLabel?: string;
  categoryHref?: string;
}

/**
 * "Related products" on the product page: hand-picked SKUs first, then
 * automatic suggestions (see resolveRelatedProducts). Renders nothing when
 * the catalog has no match for the visitor's country.
 */
export function RelatedProductsCarousel({
  product,
  limit = DEFAULT_RELATED_LIMIT,
  embedded = false,
  categoryLabel,
  categoryHref,
}: RelatedProductsCarouselProps) {
  const t = useTranslations("shop");
  const {
    catalogReady,
    countryCode,
    displayCurrency: currency,
    isAllCountries,
    openAddToQuoteDialog,
    shopConfig,
  } = useShop();
  const viewportRef = useRef<HTMLDivElement>(null);
  const [perView, setPerView] = useState(4.2);
  const [cardWidth, setCardWidth] = useState(0);

  const products = useMemo(() => {
    if (!catalogReady) return [];
    return resolveRelatedProducts(product, getShopCatalog().products, {
      limit,
      countryCode,
      currency,
    }).map((entry) => entry.product);
  }, [catalogReady, countryCode, currency, limit, product]);

  const count = products.length;
  const maxIndex = useMemo(() => {
    if (count <= 0) return 0;
    const fullyVisible = Math.max(1, Math.floor(perView));
    return Math.max(0, count - fullyVisible);
  }, [count, perView]);
  const step = cardWidth + GAP;
  const maxScroll = maxIndex * step;

  const measure = useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const per = cardsPerView(window.innerWidth);
    setPerView(per);
    const width =
      (viewport.clientWidth - SHADOW_BLEED * 2 - GAP * Math.floor(per)) / per;
    setCardWidth(Math.max(160, width));
  }, []);

  useEffect(() => {
    measure();
    const id = window.requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    // Re-measure when a hidden tab/accordion panel becomes visible.
    const observer =
      typeof ResizeObserver !== "undefined" && viewportRef.current
        ? new ResizeObserver(measure)
        : null;
    if (observer && viewportRef.current) observer.observe(viewportRef.current);
    return () => {
      observer?.disconnect();
      window.cancelAnimationFrame(id);
      window.removeEventListener("resize", measure);
    };
  }, [measure, count]);

  const carousel = useHorizontalCarousel({
    viewportRef,
    maxScroll,
    step,
    maxIndex,
    snapOnDragEnd: true,
  });

  if (!catalogReady || !currency || count === 0) return null;

  const rfqEnabled = shopConfig.rfq.enabled;

  return (
    <section
      className={embedded ? undefined : "mt-12 border-t border-border/60 pt-10"}
      aria-roledescription="carousel"
    >
      <div className="mb-4 flex items-end justify-between gap-4">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          {/* Embedded in the PDP, the section heading already shows this title. */}
          {embedded ? null : (
            <h2 className="text-lg font-semibold text-oboya-blue-dark">
              {t("relatedProducts")}
            </h2>
          )}
          {embedded && categoryHref && categoryLabel ? (
            <Link
              href={categoryHref}
              className="inline-flex min-h-11 items-center text-sm text-oboya-blue hover:underline"
            >
              {t("pdp.seeAllIn", { category: categoryLabel })}
            </Link>
          ) : null}
        </div>
        {maxIndex > 0 ? (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => carousel.go(-1)}
              aria-label={t("relatedPrev")}
              className="flex size-11 items-center justify-center rounded-full border border-oboya-blue-dark/40 md:size-9 text-oboya-blue-dark transition-colors hover:border-oboya-blue-dark hover:bg-oboya-blue-dark/5"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => carousel.go(1)}
              aria-label={t("relatedNext")}
              className="flex size-11 items-center justify-center rounded-full border border-oboya-blue-dark/40 md:size-9 text-oboya-blue-dark transition-colors hover:border-oboya-blue-dark hover:bg-oboya-blue-dark/5"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
        ) : null}
      </div>
      <div
        ref={viewportRef}
        className={cn(
          "-mx-4 -my-4 overflow-hidden px-4 py-4",
          carousel.viewportClassName,
        )}
      >
        <motion.ul
          className={cn(
            "flex items-stretch select-none",
            carousel.trackClassName,
          )}
          style={{ gap: GAP, width: "max-content", ...carousel.trackStyle }}
          animate={{ x: carousel.motionX }}
          transition={carousel.transition}
          {...carousel.trackHandlers}
        >
          {products.map((related) => (
            <li
              key={related.id}
              className="flex shrink-0 self-stretch [&>article]:h-full [&>article]:w-full"
              style={{ width: cardWidth > 0 ? cardWidth : "min(70%, 16rem)" }}
            >
              <ProductCard
                product={related}
                currency={currency}
                allCountries={isAllCountries}
                viewMode="grid"
                onAddToQuote={
                  rfqEnabled
                    ? (variantId) => openAddToQuoteDialog(related.id, variantId)
                    : undefined
                }
              />
            </li>
          ))}
        </motion.ul>
      </div>
    </section>
  );
}
