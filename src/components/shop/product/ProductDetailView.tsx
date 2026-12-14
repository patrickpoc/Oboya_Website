"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { GitCompare, Heart } from "lucide-react";
import { useTranslations } from "next-intl";
import { PackagingLogistics } from "@/components/shop/product/PackagingLogistics";
import { StockBadge, MarketAvailability } from "@/components/shop/product/StockBadge";
import { isLogisticsEmpty } from "@/lib/shop/product-logistics";
import { prioritizePackagingSpecs, resolveLogistics } from "@/lib/shop/logistics-display";
import { Link } from "@/i18n/navigation";
import { ProductColorThumbnailPicker } from "@/components/shop/product/ProductColorThumbnailPicker";
import { ProductDescriptionContent } from "@/components/shop/product/ProductDescriptionContent";
import { ProductGallery } from "@/components/shop/drawers/ProductGallery";
import { SpecificationTable } from "@/components/shop/drawers/SpecificationTable";
import {
  PDP_SECTION_HEADING,
  ProductDetailTabs,
  type ProductTab,
} from "@/components/shop/product/ProductDetailTabs";
import { PriceDisplay } from "@/components/shop/product/PriceDisplay";
import { DownloadsList } from "@/components/shop/drawers/DownloadsList";
import { RelatedProductsCarousel } from "@/components/shop/product/RelatedProductsCarousel";
import { useShop } from "@/contexts/ShopContext";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import {
  DEFAULT_COLOR_VARIANT_ID,
  getActiveVariant,
  getDisplayColorVariants,
  getFeaturedColorVariantId,
  getGalleryImagesForVariant,
  hasColorVariants,
  resolveVariantPrice,
  resolveVariantSku,
  resolveVariantMoq,
  toCartVariantId,
  getVariantDisplayName,
} from "@/lib/shop/color-variants";
import { useProductDescription } from "@/lib/shop/use-product-description";
import { useProductName } from "@/lib/shop/use-product-name";
import { RfqBadge } from "@/components/shop/product/RfqBadge";
import { getIndicativePrice } from "@/lib/shop/indicative-price";
import { getEffectiveSaleMode } from "@/lib/shop/sale-mode";
import { LocalPriceBadge } from "@/components/shop/product/LocalPriceBadge";
import { categoryRoutePath } from "@/lib/shop/category-routes";
import { COMPARE_MAX, useCompare } from "@/lib/shop/compare";
import { useFavorites } from "@/lib/shop/favorites";
import { RecentlyViewed } from "@/components/shop/home/RecentlyViewed";
import {
  useCookieConsentVisible,
  useShopActionBarVar,
} from "@/lib/shop/use-bottom-overlays";
import { useRecordRecentlyViewed } from "@/lib/shop/recently-viewed";
import { isNewProduct, isOfferProduct } from "@/lib/shop/product-flags";
import {
  DEFAULT_RELATED_LIMIT,
  resolveRelatedProducts,
} from "@/lib/shop/related-products";
import { getShopCatalog } from "@/lib/shop/catalog";
import { cn } from "@/lib/utils";
import { pickLocalizedLabel } from "@/lib/shop/localized-label";
import { buttonVariants } from "@/components/ui/button";
import { BODY_CLASS, TITLE_CLASS } from "@/components/ui/typography";

/**
 * Reports `?variant=` from its own Suspense boundary so the useSearchParams CSR bailout
 * never swallows the server-rendered PDP (the product block is the mobile LCP).
 */
function VariantParamBridge({ onChange }: { onChange: (variant: string | null) => void }) {
  const variant = useSearchParams().get("variant");
  useEffect(() => onChange(variant), [variant, onChange]);
  return null;
}

interface ProductDetailViewProps {
  product: CmsProduct;
}

export function ProductDetailView({
  product: initialProduct,
}: ProductDetailViewProps) {
  const t = useTranslations("shop");
  // undefined until VariantParamBridge has read the address bar after hydration.
  const [variantParam, setVariantParam] = useState<string | null | undefined>(undefined);
  const {
    displayCurrency: currency,
    isAllCountries,
    categories,
    openAddToQuoteDialog,
    getProductById,
    shopConfig,
    catalogReady,
    countryCode,
  } = useShop();
  const { isFavorite, toggle: toggleFavorite } = useFavorites();
  const { isCompared, toggle: toggleCompare, isFull } = useCompare();
  useRecordRecentlyViewed(initialProduct.id);
  const [compareHint, setCompareHint] = useState(false);
  const consentVisible = useCookieConsentVisible();
  const getProductName = useProductName();
  const { getDescriptionHtml, getExcerpt, locale } = useProductDescription();

  // Prefer live catalog product (colorVariants + imageColorIds) over SSG props.
  const liveProduct = getProductById(initialProduct.id) as
    CmsProduct | undefined;
  const product = useMemo(() => {
    if (!liveProduct) return initialProduct;
    return {
      ...initialProduct,
      ...liveProduct,
      // Keep localized CMS fields from the server render when present.
      name: initialProduct.name ?? liveProduct.name,
      shortDescription:
        initialProduct.shortDescription ?? liveProduct.shortDescription,
      description: initialProduct.description ?? liveProduct.description,
      seo: initialProduct.seo ?? liveProduct.seo,
      colorVariants: liveProduct.colorVariants ?? initialProduct.colorVariants,
      imageColorIds: liveProduct.imageColorIds ?? initialProduct.imageColorIds,
      defaultColor: liveProduct.defaultColor ?? initialProduct.defaultColor,
      defaultColorName:
        liveProduct.defaultColorName ?? initialProduct.defaultColorName,
      images: liveProduct.images?.length
        ? liveProduct.images
        : initialProduct.images,
    } as CmsProduct;
  }, [initialProduct, liveProduct]);

  const variants = useMemo(() => getDisplayColorVariants(product), [product]);
  const featuredVariantId = getFeaturedColorVariantId(product);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(
    featuredVariantId,
  );

  useEffect(() => {
    if (variantParam === undefined) return;
    const fromUrl = variantParam;
    if (fromUrl && variants.some((variant) => variant.id === fromUrl)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- follow ?variant= on client-side navigation
      setSelectedVariantId(fromUrl);
      return;
    }
    if (!fromUrl && hasColorVariants(product)) {
      setSelectedVariantId(featuredVariantId);
    }
  }, [featuredVariantId, product, variantParam, variants]);

  const activeVariant = getActiveVariant(product, selectedVariantId);
  const name = getProductName(product);
  const category = categories.find((item) => item.id === product.categoryId);
  const categoryLabel = category
    ? pickLocalizedLabel(locale, category.name, category.nameI18n)
    : "";
  const categoryHref = category
    ? categoryRoutePath(category)
    : "/shop";
  const price = currency
    ? resolveVariantPrice(product, activeVariant, currency)
    : 0;
  const isQuote = getEffectiveSaleMode(product) === "quote";
  const indicative =
    isAllCountries && !isQuote && currency ? getIndicativePrice(product, currency) : null;
  const localOnly = isAllCountries && !isQuote && indicative == null && price <= 0;
  const displaySku = resolveVariantSku(product, activeVariant);
  const displayMoq = resolveVariantMoq(product, activeVariant);
  const descriptionHtml = getDescriptionHtml(product.description);
  const excerpt = getExcerpt({
    shortDescription: product.shortDescription,
    description: product.description,
  });
  const cartVariantId = toCartVariantId(activeVariant?.id);
  const variantName = activeVariant
    ? getVariantDisplayName(activeVariant, locale)
    : "";
  const favorite = isFavorite(product.id);
  const compared = isCompared(product.id);

  const benefits = (
    shopConfig.home.benefitBulletsI18n[
      locale as keyof typeof shopConfig.home.benefitBulletsI18n
    ]?.trim() ||
    shopConfig.home.benefitBulletsI18n.en?.trim() ||
    t("pdp.defaultBenefits")
  )
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const logistics = resolveLogistics(product, activeVariant);
  const hasLogistics = !isLogisticsEmpty(logistics);
  const prioritized = useMemo(
    () => (hasLogistics ? { specs: product.specs, highlighted: 0 } : prioritizePackagingSpecs(product.specs)),
    [hasLogistics, product.specs],
  );
  const keySpecs = product.specs.slice(0, 5);

  const galleryImages = useMemo(() => {
    return getGalleryImagesForVariant(product, activeVariant?.id ?? null);
    // eslint-disable-next-line react-hooks/preserve-manual-memoization -- stable identity is required: ProductGallery resets the active image whenever `images` changes
  }, [activeVariant, product]);

  const hasRelated = useMemo(
    () =>
      catalogReady &&
      !!currency &&
      resolveRelatedProducts(product, getShopCatalog().products, {
        limit: DEFAULT_RELATED_LIMIT,
        countryCode,
        currency,
      }).length > 0,
    [catalogReady, countryCode, currency, product],
  );

  const tabs: ProductTab[] = [];
  if (descriptionHtml.trim()) {
    tabs.push({
      id: "description",
      label: t("pdp.tabs.description"),
      content: (
        <ProductDescriptionContent
          html={descriptionHtml}
          fallbackHtml={product.description.en}
          title=""
        />
      ),
    });
  }
  if (product.specs.length > 0) {
    tabs.push({
      id: "specifications",
      label: t("pdp.tabs.specifications"),
      content: <SpecificationTable specs={prioritized.specs} highlightCount={prioritized.highlighted} />,
    });
  }
  if (product.documents.length > 0) {
    tabs.push({
      id: "downloads",
      label: t("pdp.tabs.downloads"),
      content: <DownloadsList documents={product.documents} />,
    });
  }

  if (hasRelated) {
    tabs.push({
      id: "related",
      label: t("pdp.tabs.related"),
      content: (
        <RelatedProductsCarousel
          product={product}
          embedded
          categoryLabel={categoryLabel}
          categoryHref={categoryHref}
        />
      ),
    });
  }
  const rfqEnabled = shopConfig.rfq.enabled;
  const showActionBar = !consentVisible;
  useShopActionBarVar(64, showActionBar);
  const addToQuote = () => openAddToQuoteDialog(product.id, cartVariantId);
  const showPrice = !isQuote && !localOnly && !!currency;

  const actions = (
    <div className="mt-4 flex flex-col gap-2">
      {rfqEnabled ? (
        <button
          type="button"
          onClick={addToQuote}
          className={buttonVariants({
            className:
              "h-auto min-h-11 w-full rounded-full bg-oboya-green px-4 py-2 leading-tight whitespace-normal text-oboya-blue-dark hover:bg-oboya-green/90",
          })}
        >
          {t("pdp.addToQuoteList")}
        </button>
      ) : null}
      <Link
        href="/contact#contact-form"
        className={buttonVariants({
          variant: "outline",
          className: "min-h-11 h-11 w-full rounded-full",
        })}
      >
        {t("pdp.talkToSales")}
      </Link>
    </div>
  );

  const iconButton =
    "flex size-11 items-center justify-center rounded-full border border-border/70 bg-white text-oboya-blue-dark transition-colors focus-visible:ring-2 focus-visible:ring-oboya-blue";

  return (
    <div
      className={cn(
        "mx-auto max-w-7xl px-[var(--container-padding)] py-5 md:py-10 lg:pb-12",
        showActionBar ? "pb-24" : "pb-6",
      )}
    >
      <Suspense fallback={null}>
        <VariantParamBridge onChange={setVariantParam} />
      </Suspense>
      <nav aria-label={t("pdp.breadcrumbLabel")} className="mb-4 md:mb-5">
        <ol className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground sm:text-sm">
          <li>
            <Link
              href="/shop"
              className="inline-flex min-h-8 items-center hover:text-oboya-blue hover:underline"
            >
              {t("pdp.breadcrumbShop")}
            </Link>
          </li>
          {category ? (
            <>
              <li aria-hidden>›</li>
              <li>
                <Link
                  href={categoryHref}
                  className="inline-flex min-h-8 items-center hover:text-oboya-blue hover:underline"
                >
                  {categoryLabel}
                </Link>
              </li>
            </>
          ) : null}
          <li aria-hidden>›</li>
          <li
            aria-current="page"
            className="min-w-0 truncate font-medium text-oboya-blue-dark"
          >
            {name}
          </li>
        </ol>
      </nav>

      <div className="grid gap-6 md:grid-cols-2 md:items-start md:gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_20rem] lg:gap-10">
        <div className="min-w-0">
          <ProductGallery
            images={galleryImages}
            alt={name}
            videos={product.videos}
          />
        </div>

        <div className="min-w-0">
          <div className="flex min-h-4 flex-wrap items-center gap-2">
            {categoryLabel ? (
              <p className="text-xs font-medium uppercase tracking-wide text-oboya-blue">
                {categoryLabel}
              </p>
            ) : null}
            {isOfferProduct(product) ? (
              <span className="rounded-full bg-oboya-orange px-2 py-0.5 text-[10px] font-semibold text-white">
                {t("card.badgeOffer")}
              </span>
            ) : null}
            {isNewProduct(product) ? (
              <span className="rounded-full bg-oboya-green px-2 py-0.5 text-[10px] font-semibold text-oboya-blue-dark">
                {t("card.badgeNew")}
              </span>
            ) : null}
          </div>
          <div className="mt-2 flex items-start justify-between gap-3">
            <h1
              className={cn(
                TITLE_CLASS,
                "min-w-0 text-oboya-blue-dark lg:text-[1.75rem] lg:leading-tight",
              )}
            >
              {name}
            </h1>
            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                onClick={() => toggleFavorite(product.id)}
                aria-pressed={favorite}
                aria-label={t(
                  favorite ? "card.removeFavorite" : "card.addFavorite",
                  { name },
                )}
                className={cn(iconButton, "hover:text-oboya-orange")}
              >
                <Heart
                  aria-hidden
                  className={cn(
                    "size-5",
                    favorite && "fill-current text-oboya-orange",
                  )}
                />
              </button>
              <button
                type="button"
                onClick={() => {
                  const ok = toggleCompare(product.id);
                  setCompareHint(!ok);
                }}
                aria-pressed={compared}
                aria-label={t(
                  compared ? "card.removeCompare" : "card.addCompare",
                  { name },
                )}
                title={
                  !compared && isFull
                    ? t("card.compareFull", { max: COMPARE_MAX })
                    : undefined
                }
                className={cn(
                  iconButton,
                  compared && "border-oboya-green bg-oboya-green text-oboya-blue-dark",
                )}
              >
                <GitCompare aria-hidden className="size-5" />
              </button>
            </div>
          </div>
          {compareHint ? (
            <p role="status" className="mt-2 text-xs text-oboya-orange">
              {t("card.compareFull", { max: COMPARE_MAX })}
            </p>
          ) : null}
          {displaySku ? (
            <p className="mt-2 text-sm text-muted-foreground">
              {t("pdp.sku", { sku: displaySku })}
            </p>
          ) : null}
          {excerpt ? (
            <p className={cn(BODY_CLASS, "mt-3 text-oboya-blue-dark/80")}>
              {excerpt}
            </p>
          ) : null}
          <p className="mt-4">
            <span className="inline-flex items-center rounded-full bg-oboya-green px-3 py-1 text-sm font-medium text-oboya-blue-dark">
              {variants.length > 0 && hasColorVariants(product)
                ? t("pdp.optionsChip", { count: variants.length })
                : t("pdp.moqChip", { count: displayMoq })}
            </span>
          </p>

          {hasLogistics ? <PackagingLogistics logistics={logistics} className="mt-6" /> : null}

          {keySpecs.length > 0 ? (
            <div className="mt-6">
              <h2 className="text-sm font-semibold text-oboya-blue-dark">
                {t("pdp.keySpecs")}
              </h2>
              <dl className="mt-2 grid grid-cols-2 divide-y divide-border/60 border-y border-border/60 text-sm">
                {keySpecs.map((spec, i) => (
                  <div
                    key={`${i}-${spec.label}`}
                    className="col-span-2 grid grid-cols-2 gap-3 py-2"
                  >
                    <dt className="text-muted-foreground">{spec.label}</dt>
                    <dd className="min-w-0 break-words font-medium text-oboya-blue-dark">
                      {spec.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : null}

          {benefits.length > 0 ? (
            <div className="mt-6">
              <h2 className="sr-only">{t("pdp.benefits")}</h2>
              <ul className="space-y-2 text-sm text-oboya-blue-dark/80">
                {benefits.map((line, i) => (
                  <li key={`${i}-${line}`} className="flex items-start gap-2">
                    <span
                      aria-hidden
                      className="mt-1.5 size-2 shrink-0 rounded-full bg-oboya-green"
                    />
                    {line}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <aside
          aria-label={t("pdp.stickyBarLabel")}
          className="min-w-0 rounded-2xl border border-border/70 bg-white p-4 sm:p-5 md:col-span-2 lg:sticky lg:top-44 lg:col-span-1"
        >
          <div className="mb-3 flex min-h-5 flex-wrap items-center gap-2">
            <StockBadge status={product.stockStatus} isQuote={isQuote} />
            <MarketAvailability product={product} />
          </div>
          {isQuote ? (
            <>
              <RfqBadge />
              <p className="mt-3 rounded-lg border border-oboya-yellow-dark/30 bg-oboya-yellow-light/25 p-3 text-sm text-oboya-blue-dark">
                {t("pdp.onDemandBox")}
              </p>
            </>
          ) : localOnly ? (
            <>
              <LocalPriceBadge />
              <p className="mt-2 text-xs text-muted-foreground">
                {t("selectCountryForPrice")}
              </p>
            </>
          ) : showPrice && currency ? (
            <>
              <p className="flex items-baseline gap-1">
                {indicative ? (
                  <span className="text-sm text-muted-foreground">{t("pdp.indicativeFrom")}</span>
                ) : null}
                <PriceDisplay amount={indicative ?? price} currency={currency} size="lg" />
                <span className="text-sm text-muted-foreground">
                  {t("pdp.perUnit")}
                </span>
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {indicative
                  ? t("pdp.indicativeDisclaimer")
                  : variantName
                  ? t("pdp.estimatedPriceVariant", { variant: variantName })
                  : t("pdp.estimatedPriceNote")}
              </p>
            </>
          ) : null}

          {hasColorVariants(product) ? (
            <ProductColorThumbnailPicker
              className="mt-5"
              product={product}
              variants={variants}
              selectedId={activeVariant?.id ?? DEFAULT_COLOR_VARIANT_ID}
              onSelect={setSelectedVariantId}
              label={t("variationLabel")}
            />
          ) : null}

          {isQuote ? (
            <dl className="mt-4 divide-y divide-border/60 border-y border-border/60 text-sm">
              <div className="flex justify-between gap-3 py-2">
                <dt className="text-muted-foreground">{t("pdp.moqRow")}</dt>
                <dd className="font-medium text-oboya-blue-dark">
                  {displayMoq}
                </dd>
              </div>
              <div className="flex justify-between gap-3 py-2">
                <dt className="text-muted-foreground">{t("pdp.priceRow")}</dt>
                <dd className="text-right font-medium text-oboya-blue-dark">
                  {t("pdp.sharedInQuote")}
                </dd>
              </div>
              <div className="flex justify-between gap-3 py-2">
                <dt className="text-muted-foreground">
                  {t("pdp.leadTimeRow")}
                </dt>
                <dd className="text-right font-medium text-oboya-blue-dark">
                  {t("pdp.sharedInQuote")}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="mt-4 flex justify-between gap-3 rounded-lg bg-oboya-green/10 px-3 py-2 text-sm">
              <span className="text-oboya-blue-dark">{t("pdp.moqRow")}</span>
              <span className="font-semibold text-oboya-blue">
                {displayMoq}
              </span>
            </p>
          )}

          {actions}

          <p className="mt-3 text-xs text-muted-foreground">{t("pdp.leadTimeNote")}</p>

          <p className="mt-2 text-xs text-muted-foreground">
            {t("pdp.soldBy")}{" "}
            <span className="font-medium text-oboya-blue-dark">
              {t("pdp.seller")}
            </span>
          </p>
        </aside>
      </div>

      <ProductDetailTabs tabs={tabs} />

      <div className="mt-10 border-t border-border/60 [&:not(:has(section))]:hidden">
        <RecentlyViewed excludeId={product.id} headingClassName={PDP_SECTION_HEADING} />
      </div>

      {showActionBar ? (
        <div
          role="region"
          aria-label={t("pdp.stickyBarLabel")}
          className="fixed inset-x-0 bottom-0 z-30 border-t border-border/70 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
        >
          <div className="flex h-16 items-center gap-3 px-[var(--container-padding)]">
            <div className="min-w-0 flex-1">
              {isQuote ? (
                <p className="line-clamp-2 text-sm leading-snug font-semibold text-oboya-blue-dark">
                  {t("pdp.onDemand")}
                </p>
              ) : showPrice && currency ? (
                <div className="flex items-baseline gap-1.5">
                  {indicative ? <span className="text-xs text-muted-foreground">{t("pdp.indicativeFrom")}</span> : null}
                  <PriceDisplay amount={indicative ?? price} currency={currency} size="sm" className="text-lg" />
                </div>
              ) : localOnly ? (
                <p className="line-clamp-2 text-xs leading-snug font-semibold text-oboya-blue-dark">
                  {t("localPriceOnly")}
                </p>
              ) : null}
            </div>
            {rfqEnabled ? (
              <button
                type="button"
                onClick={addToQuote}
                className={buttonVariants({
                  className:
                    "h-auto min-h-11 max-w-[62%] shrink-0 rounded-full bg-oboya-green px-4 py-1.5 text-sm leading-tight whitespace-normal text-oboya-blue-dark hover:bg-oboya-green/90",
                })}
              >
                {t("pdp.addToQuoteList")}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
