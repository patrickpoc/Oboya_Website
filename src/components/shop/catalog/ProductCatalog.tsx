"use client";

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { useShop } from "@/contexts/ShopContext";
import { ProductCard } from "@/components/shop/catalog/ProductCard";
import { FilterChips } from "@/components/shop/catalog/FilterChips";
import { CatalogDownloadMenu } from "@/components/shop/catalog/CatalogDownloadMenu";
import {
  EmptyResults,
  LoadingSkeleton,
} from "@/components/shop/states/ShopStateViews";
import { SortDropdown } from "@/components/shop/toolbar/SortDropdown";
import { ViewSwitcher } from "@/components/shop/toolbar/ViewSwitcher";
import { ALL_COUNTRIES_CURRENCY } from "@/lib/shop/market";
import { countActiveSkus } from "@/lib/shop/color-variants";

export function ProductCatalog({
  onBackToHome,
}: {
  onBackToHome?: () => void;
}) {
  const t = useTranslations("shop");
  const {
    isAllCountries,
    displayCurrency,
    viewMode,
    displayedProducts,
    filteredProducts,
    hasMoreProducts,
    loadMoreProducts,
    status,
    openAddToQuoteDialog,
    shopConfig,
    clearFilters,
    setSearch,
  } = useShop();
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const activeSkuCount = countActiveSkus(filteredProducts);
  const rfqEnabled = shopConfig.rfq.enabled;
  const currency = displayCurrency ?? ALL_COUNTRIES_CURRENCY;

  useEffect(() => {
    const node = loadMoreRef.current;
    if (!node || !hasMoreProducts) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          loadMoreProducts();
        }
      },
      { rootMargin: "320px 0px", threshold: 0 },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMoreProducts, loadMoreProducts, displayedProducts.length]);

  if (status === "loading") {
    return <LoadingSkeleton viewMode={viewMode} />;
  }

  if (filteredProducts.length === 0) {
    return <EmptyResults />;
  }

  return (
    <div>
      <div className="mb-3 flex items-end justify-between gap-3 lg:mb-4">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {t("resultsCount", { count: activeSkuCount })}
          </p>
          <CatalogDownloadMenu />
          {/* Below lg the header already has a "Back to home" chip. */}
          <button
            type="button"
            className="hidden min-h-11 items-center text-sm font-medium text-oboya-blue hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oboya-green lg:inline-flex"
            onClick={() => {
              clearFilters();
              setSearch("");
              onBackToHome?.();
            }}
          >
            {t("home.backToShop")}
          </button>
        </div>
        <div className="flex shrink-0 items-end gap-2 lg:gap-3">
          <SortDropdown className="max-lg:w-[9.5rem] max-lg:min-w-0 max-sm:w-[8.25rem] max-lg:[&>span:first-child]:sr-only" />
          <ViewSwitcher className="max-lg:[&>span:first-child]:sr-only" />
        </div>
      </div>
      {isAllCountries ? (
        <p className="mb-3 text-xs leading-snug text-muted-foreground">
          {t("allCountriesPriceNote")}
        </p>
      ) : null}
      <FilterChips />

      {viewMode === "grid" ? (
        <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 lg:gap-4 xl:gap-5">
          {displayedProducts.map((product, index) => (
            <li key={product.id} className="grid">
              <ProductCard
                Heading="h2"
                product={product}
                currency={currency}
                allCountries={isAllCountries}
                eager={index < 2}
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
      ) : (
        <ul className="space-y-3">
          {displayedProducts.map((product) => (
            <li key={product.id}>
              <ProductCard
                Heading="h2"
                product={product}
                currency={currency}
                allCountries={isAllCountries}
                viewMode="list"
                onAddToQuote={
                  rfqEnabled
                    ? (variantId) => openAddToQuoteDialog(product.id, variantId)
                    : undefined
                }
              />
            </li>
          ))}
        </ul>
      )}

      {hasMoreProducts ? (
        <div
          ref={loadMoreRef}
          className="mt-8 flex items-center justify-center gap-2 py-2"
          aria-busy="true"
          aria-live="polite"
        >
          <span
            className="size-5 animate-spin rounded-full border-2 border-oboya-green/25 border-t-oboya-green"
            aria-hidden
          />
          <span className="text-sm text-muted-foreground">{t("loadMore")}</span>
        </div>
      ) : null}
    </div>
  );
}
