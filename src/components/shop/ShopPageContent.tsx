"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { Container } from "@/components/ui/container";
import { useShop } from "@/contexts/ShopContext";
import { usePathname } from "@/i18n/navigation";
import { parseCategoryRoutePath } from "@/lib/shop/category-routes";
import { parseShopUrlState } from "@/lib/shop/url-state";
import { ShopHeader } from "@/components/shop/header/ShopHeader";
import { ShopHome } from "@/components/shop/home/ShopHome";
import { FilterSidebar, FilterDrawer } from "@/components/shop/catalog/FilterSidebar";
import { ProductCatalog } from "@/components/shop/catalog/ProductCatalog";
import { ShopOverlays } from "@/components/shop/ShopOverlays";
import {
  CatalogLoading,
  ErrorState,
  OfflineBanner,
} from "@/components/shop/states/ShopStateViews";

/** Drops `?all=1` before the state clears rewrite the address bar. */
function leaveAllProducts() {
  const next = new URLSearchParams(window.location.search);
  next.delete("all");
  const qs = next.toString();
  window.history.replaceState(window.history.state, "", window.location.pathname + (qs ? `?${qs}` : ""));
}

const noopSubscribe = () => () => {};
/** Address-bar query without useSearchParams, so the static HTML keeps the SSR listing (no CSR bailout). */
const readSearch = () => window.location.search;
const readServerSearch = () => "";

export function ShopPageContent({ seo, heading }: { seo?: ReactNode; heading?: string }) {
  const { status, catalogReady, filteredProducts, search, activeFilterCount, shopConfig } =
    useShop();
  // Home only without listing params; "All products" links to /shop?all=1.
  const params = new URLSearchParams(useSyncExternalStore(noopSubscribe, readSearch, readServerSearch));
  const onCategoryRoute = parseCategoryRoutePath(usePathname()) !== null;
  const url = parseShopUrlState(params, {
    sort: shopConfig.catalog.defaultSort,
    view: shopConfig.catalog.defaultViewMode,
  });
  const isHome =
    !onCategoryRoute &&
    !url.all &&
    search.trim() === "" &&
    activeFilterCount === 0 &&
    (!params.has("sort") || url.sort === shopConfig.catalog.defaultSort) &&
    (!params.has("view") || url.view === shopConfig.catalog.defaultViewMode);
  const hasProducts = filteredProducts.length > 0;

  if (!catalogReady) {
    // Server-rendered listing (crawlable) stands in for the loading skeleton.
    // The header renders too, so the takeover does not shift the page down.
    if (seo) {
      return (
        <>
          <ShopHeader showHome={!isHome} />
          {seo}
        </>
      );
    }
    return (
      <section className="py-6 md:py-12">
        <Container size="wide">
          <CatalogLoading />
        </Container>
      </section>
    );
  }

  return (
    <>
      {heading && isHome ? <h1 className="sr-only">{heading}</h1> : null}
      {status === "offline" && <OfflineBanner />}

      <ShopHeader showHome={!isHome} />

      {isHome && !(status === "error" && !hasProducts) ? (
        <ShopHome />
      ) : (
      <section className="py-5 pb-24 md:py-12 lg:pb-12">
        <Container size="wide">
          {heading ? (
            <h1 className="mb-5 text-2xl font-semibold text-oboya-blue-dark md:text-3xl">{heading}</h1>
          ) : null}
          {status === "error" && !hasProducts ? (
            <ErrorState />
          ) : (
            <div className="flex gap-5 lg:gap-6">
              <div className="hidden w-56 shrink-0 xl:w-60 lg:block">
                <FilterSidebar />
              </div>

              <div className="min-w-0 flex-1">
                {status === "error" && <ErrorState inline />}
                <ProductCatalog onBackToHome={leaveAllProducts} />
              </div>
            </div>
          )}
        </Container>
      </section>
      )}

      <FilterDrawer />
      <ShopOverlays />
    </>
  );
}
