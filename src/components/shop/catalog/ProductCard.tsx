"use client";

import Image from "next/image";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Check, FileText, GitCompare, Heart } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { StockBadge } from "@/components/shop/product/StockBadge";
import { getCardLogisticsCounts, resolveLogistics } from "@/lib/shop/logistics-display";
import { Link } from "@/i18n/navigation";
import { ColorSwatchGroup } from "@/components/shop/ColorSwatchGroup";
import { buttonVariants } from "@/components/ui/button";
import { needsUnoptimized } from "@/lib/shop/image-host";
import {
  DEFAULT_COLOR_VARIANT_ID,
  getActiveVariant,
  getDisplayColorVariants,
  getFeaturedColorVariantId,
  hasColorVariants,
  resolveVariantImage,
  resolveVariantPrice,
  resolveVariantSku,
  resolveVariantMoq,
  toCartVariantId,
} from "@/lib/shop/color-variants";
import { useProductName } from "@/lib/shop/use-product-name";
import { useProductDescription } from "@/lib/shop/use-product-description";
import type { ShopProduct } from "@/lib/shop/types";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import { getEffectiveSaleMode } from "@/lib/shop/sale-mode";
import { getIndicativePrice } from "@/lib/shop/indicative-price";
import { PriceDisplay } from "@/components/shop/product/PriceDisplay";
import { COMPARE_MAX, useCompare } from "@/lib/shop/compare";
import { useFavorites } from "@/lib/shop/favorites";
import { isNewProduct, isOfferProduct } from "@/lib/shop/product-flags";
import { cn } from "@/lib/utils";

interface ProductCardProps {
  product: ShopProduct;
  currency: string;
  /** Under All countries a product without a price in `currency` shows "Local price only". */
  allCountries?: boolean;
  viewMode?: "grid" | "list";
  onAddToQuote?: (variantId?: string | null) => void;
  isBestSeller?: boolean;
  /** Above-the-fold card (first grid row): load eagerly at high priority, it is usually the LCP. */
  eager?: boolean;
  /** Heading level of the name; h2 when the card sits directly under the page h1. */
  Heading?: "h2" | "h3";
}

function ProductCardComponent({
  product,
  currency,
  allCountries = false,
  viewMode = "grid",
  onAddToQuote,
  isBestSeller = false,
  eager = false,
  Heading = "h3",
}: ProductCardProps) {
  const t = useTranslations("shop");
  const locale = useLocale();
  const getProductName = useProductName();
  const { getShortDescription } = useProductDescription();
  const name = getProductName(product as Parameters<typeof getProductName>[0]);
  const shortDescription = getShortDescription(
    (product as CmsProduct).shortDescription
  );
  const variants = useMemo(() => getDisplayColorVariants(product), [product]);
  const featuredVariantId = getFeaturedColorVariantId(product);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(
    () => (variants.length > 0 ? featuredVariantId : null)
  );
  const activeVariant = getActiveVariant(product, selectedVariantId);
  const price = resolveVariantPrice(product, activeVariant, currency);
  const isQuote = getEffectiveSaleMode(product) === "quote";
  // On Demand takes precedence over the local price badge.
  // Under All countries the price is indicative: the lowest public one, never for quote-only items.
  const indicative = allCountries && !isQuote ? getIndicativePrice(product, currency) : null;
  const localOnly = allCountries && !isQuote && indicative == null && price <= 0;
  const imageSrc = resolveVariantImage(product, activeVariant);
  const displaySku = resolveVariantSku(product, activeVariant);
  const displayMoq = resolveVariantMoq(product, activeVariant);
  const { unitsPerCase, casesPerPallet } = getCardLogisticsCounts(resolveLogistics(product, activeVariant));
  const nf = new Intl.NumberFormat(locale);
  const packLine = [
    unitsPerCase ? t("card.perCase", { count: nf.format(unitsPerCase) }) : null,
    casesPerPallet ? t("card.casesPerPallet", { count: nf.format(casesPerPallet) }) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const showSwatches = hasColorVariants(product);
  const cartVariantId = toCartVariantId(activeVariant?.id);
  // The detail page opens on the featured color, so the base color needs an explicit param.
  const detailVariantParam =
    cartVariantId ??
    (activeVariant && featuredVariantId !== DEFAULT_COLOR_VARIANT_ID
      ? DEFAULT_COLOR_VARIANT_ID
      : null);
  const detailHref = `/shop/products/${product.sku || product.id}${
    detailVariantParam ? `?variant=${encodeURIComponent(detailVariantParam)}` : ""
  }`;

  const { isFavorite, toggle: toggleFavorite } = useFavorites();
  const { isCompared, toggle: toggleCompare } = useCompare();
  const [compareHint, setCompareHint] = useState(false);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (hintTimer.current) clearTimeout(hintTimer.current);
    },
    []
  );
  const favorite = isFavorite(product.id);
  const compared = isCompared(product.id);
  const onCompare = () => {
    if (toggleCompare(product.id)) return;
    setCompareHint(true);
    if (hintTimer.current) clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => setCompareHint(false), 2500);
  };

  const badge = isOfferProduct(product)
    ? { label: t("card.badgeOffer"), className: "bg-oboya-orange text-white" }
    : isNewProduct(product)
      ? { label: t("card.badgeNew"), className: "bg-oboya-green text-oboya-blue-dark" }
      : isBestSeller
        ? { label: t("card.badgeBestSeller"), className: "bg-oboya-yellow-light text-oboya-blue-dark" }
        : null;

  const list = viewMode === "list";

  const priceLine = isQuote ? (
    <span className="inline-flex w-fit items-center gap-1 rounded-full bg-oboya-blue/10 px-2 py-0.5 text-[11px] font-semibold text-oboya-blue">
      <FileText aria-hidden className="size-3" />
      {t("card.askForQuotation")}
    </span>
  ) : localOnly ? (
    <p title={t("selectCountryForPrice")} className="text-sm font-semibold text-oboya-blue-dark">
      {t("localPriceOnly")}
      <span className="sr-only"> {t("selectCountryForPrice")}</span>
    </p>
  ) : (
    <p
      title={indicative ? t("card.indicativeNote") : undefined}
      className="flex flex-wrap items-baseline gap-x-1"
    >
      {indicative ? <span className="text-xs text-muted-foreground">{t("card.from")}</span> : null}
      <PriceDisplay amount={indicative ?? price} currency={currency} size="sm" />
      <span className="text-xs text-muted-foreground">{t("card.perUnit")}</span>
      {indicative ? <span className="sr-only">{t("card.indicativeNote")}</span> : null}
    </p>
  );

  return (
    <article
      className={cn(
        "group relative flex overflow-hidden rounded-xl border border-border/70 bg-white shadow-[0_1px_2px_rgba(1,32,63,0.05)] transition-shadow hover:shadow-[0_10px_24px_-14px_rgba(1,32,63,0.3)]",
        list ? "flex-col sm:flex-row" : "flex-col"
      )}
    >
      <div
        className={cn(
          "relative shrink-0 bg-oboya-soft-white",
          list ? "aspect-[5/4] w-full sm:aspect-auto sm:w-32 md:w-40" : "aspect-[5/4]"
        )}
      >
        <Link
          href={detailHref}
          aria-label={t("card.viewProduct", { name })}
          className="absolute inset-0"
        >
          <Image
            key={imageSrc}
            src={imageSrc}
            alt=""
            fill
            unoptimized={needsUnoptimized(imageSrc)}
            {...(eager ? { loading: "eager" as const, fetchPriority: "high" as const } : {})}
            className="object-contain p-2 transition-opacity duration-200 group-hover:opacity-95"
            sizes={
              list
                ? "(max-width: 640px) 100vw, 160px"
                : "(max-width: 1024px) 50vw, (max-width: 1280px) 33vw, 25vw"
            }
          />
        </Link>
        {badge ? (
          <span
            className={cn(
              "pointer-events-none absolute top-2 left-2 rounded-full px-2 py-0.5 text-[10px] font-semibold leading-4",
              badge.className
            )}
          >
            {badge.label}
          </span>
        ) : null}
        <button
          type="button"
          onClick={() => toggleFavorite(product.id)}
          aria-pressed={favorite}
          aria-label={t(favorite ? "card.removeFavorite" : "card.addFavorite", { name })}
          className="absolute top-1.5 right-1.5 flex size-9 items-center after:absolute after:-inset-1 after:content-[''] justify-center rounded-full bg-white/90 text-oboya-blue-dark shadow transition-colors hover:text-oboya-orange focus-visible:ring-2 focus-visible:ring-oboya-blue"
        >
          <Heart
            aria-hidden
            className={cn("size-4", favorite && "fill-current text-oboya-orange")}
          />
        </button>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-1.5 px-2.5 pb-2.5 pt-2 sm:px-3.5 sm:pb-3.5 sm:pt-2.5">
        <Heading className="line-clamp-2 text-sm leading-snug font-semibold break-words text-oboya-blue-dark [hyphens:auto]">
          <Link href={detailHref} className="hover:text-oboya-blue">
            {name}
          </Link>
        </Heading>
        {displaySku ? (
          <p className="truncate text-xs text-muted-foreground">
            {t("card.sku", { sku: displaySku })}
          </p>
        ) : null}
        {list && shortDescription ? (
          <p className="line-clamp-2 hidden text-xs text-muted-foreground sm:block">
            {shortDescription}
          </p>
        ) : null}
        {showSwatches ? (
          <ColorSwatchGroup
            className="mt-0.5"
            variants={variants}
            selectedId={activeVariant?.id ?? DEFAULT_COLOR_VARIANT_ID}
            onSelect={setSelectedVariantId}
            currency={isQuote ? null : currency}
          />
        ) : null}
        <div className="mt-auto space-y-0.5 pt-1">
          {priceLine}
          <p className="text-xs leading-snug text-oboya-blue">{t("card.moqShort", { count: displayMoq })}</p>
          {packLine ? <p className="text-xs leading-snug text-muted-foreground">{packLine}</p> : null}
          <StockBadge status={product.stockStatus} isQuote={isQuote} />
        </div>
      </div>

      <div
        className={cn(
          "flex flex-col gap-1 px-2.5 pb-2.5 sm:px-3.5 sm:pb-3.5",
          list && "sm:w-52 sm:shrink-0 sm:justify-center sm:pt-3.5"
        )}
      >
        {onAddToQuote ? (
          <button
            type="button"
            onClick={() => onAddToQuote(cartVariantId)}
            className={buttonVariants({
              size: "sm",
              className:
                "h-auto min-h-11 w-full rounded-full bg-oboya-green px-2 py-1.5 text-xs leading-tight font-semibold whitespace-normal text-oboya-blue-dark hover:bg-oboya-green/90 sm:min-h-9 sm:px-2.5",
            })}
          >
            <span className="sm:hidden">{t("addToQuote")}</span>
            <span className="hidden sm:inline">{t("card.addToQuoteList")}</span>
          </button>
        ) : null}
        <button
          type="button"
          onClick={onCompare}
          aria-pressed={compared}
          aria-label={t("card.addCompare", { name })}
          className={cn(
            "inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full border px-2 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-oboya-blue/40 focus-visible:outline-none sm:min-h-9",
            compared
              ? "border-oboya-blue bg-oboya-blue/10 text-oboya-blue"
              : "border-border bg-white text-oboya-blue-dark hover:border-oboya-blue hover:text-oboya-blue"
          )}
        >
          {compared ? (
            <Check aria-hidden className="size-3.5" />
          ) : (
            <GitCompare aria-hidden className="size-3.5" />
          )}
          {t("card.compare")}
        </button>
        {compareHint ? (
          <p role="status" className="text-xs leading-snug text-oboya-orange">
            {t("card.compareFull", { max: COMPARE_MAX })}
          </p>
        ) : null}
      </div>
    </article>
  );
}

export const ProductCard = memo(ProductCardComponent);
