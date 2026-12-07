"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { ProductCard } from "@/components/shop/catalog/ProductCard";
import { SUBTITLE_CLASS } from "@/components/ui/typography";
import { useShop } from "@/contexts/ShopContext";
import { ALL_COUNTRIES_CURRENCY } from "@/lib/shop/market";
import type { ShopProduct } from "@/lib/shop/types";
import { cn } from "@/lib/utils";

interface ProductCardCarouselProps {
  id: string;
  title: string;
  hint?: string;
  products: ShopProduct[];
  seeAllHref?: string;
  seeAllLabel?: string;
  headingLevel?: 2 | 3;
  action?: React.ReactNode;
  belowHeader?: React.ReactNode;
  headingClassName?: string;
}

const NAV_BUTTON =
  "hidden size-11 items-center justify-center rounded-full border border-border bg-white text-oboya-blue-dark transition-colors hover:bg-oboya-soft-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oboya-green disabled:pointer-events-none disabled:opacity-40 lg:inline-flex";

export function ProductCardCarousel({
  id,
  title,
  hint,
  products,
  seeAllHref,
  seeAllLabel,
  headingLevel = 2,
  action,
  belowHeader,
  headingClassName,
}: ProductCardCarouselProps) {
  const t = useTranslations("shop");
  const { isAllCountries, displayCurrency, openAddToQuoteDialog, shopConfig } = useShop();
  const currency = displayCurrency ?? ALL_COUNTRIES_CURRENCY;
  const rfqEnabled = shopConfig.rfq.enabled;
  const trackRef = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });
  const Heading = headingLevel === 2 ? "h2" : "h3";

  const update = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    setEdges({
      start: el.scrollLeft <= 4,
      end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4,
    });
  }, []);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [update, products.length]);

  const page = (dir: 1 | -1) => {
    const el = trackRef.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * el.clientWidth, behavior: reduce ? "auto" : "smooth" });
  };

  if (products.length === 0) return null;

  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-64">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-x-3 gap-y-1 sm:mb-4">
        <div className="min-w-0">
          <Heading id={`${id}-title`} className={headingClassName ?? SUBTITLE_CLASS}>
            {title}
          </Heading>
          {hint ? <p className="mt-1 text-sm text-muted-foreground">{hint}</p> : null}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {action}
          {seeAllHref && seeAllLabel ? (
            <Link
              href={seeAllHref}
              className="inline-flex min-h-11 items-center text-sm font-medium text-oboya-blue hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oboya-green"
            >
              {seeAllLabel}
            </Link>
          ) : null}
          <button
            type="button"
            className={NAV_BUTTON}
            onClick={() => page(-1)}
            disabled={edges.start}
            aria-label={t("home.carouselPrev")}
          >
            <ChevronLeft className="size-5" aria-hidden />
          </button>
          <button
            type="button"
            className={NAV_BUTTON}
            onClick={() => page(1)}
            disabled={edges.end}
            aria-label={t("home.carouselNext")}
          >
            <ChevronRight className="size-5" aria-hidden />
          </button>
        </div>
      </div>
      {belowHeader}
      <ul
        ref={trackRef}
        onScroll={update}
        className={cn(
          "-mx-[var(--container-padding)] flex snap-x snap-mandatory -my-2 gap-3 overflow-x-auto px-[var(--container-padding)] py-3 sm:gap-4",
          "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:-mx-2 lg:scroll-px-2 lg:px-2"
        )}
      >
        {products.map((product) => (
          <li
            key={product.id}
            className="grid w-[72vw] max-w-64 shrink-0 snap-start md:w-[calc((100%-2rem)/3)] md:max-w-none lg:w-[calc((100%-3rem)/4)] xl:w-[calc((100%-4rem)/5)]"
          >
            <ProductCard
              product={product}
              currency={currency}
              allCountries={isAllCountries}
              viewMode="grid"
              onAddToQuote={
                rfqEnabled
                  ? (variantId) => openAddToQuoteDialog(product.id, variantId)
                  : undefined
              }
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
