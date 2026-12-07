"use client";

import { Container } from "@/components/ui/container";
import { useShop } from "@/contexts/ShopContext";
import { useSearchParams } from "next/navigation";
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

export function ShopPageContent() {
  const { status, catalogReady, filteredProducts, search, activeFilterCount, shopConfig } =
    useShop();
  // Home only without listing params; "All products" links to /shop?all=1.
  const params = useSearchParams();
  const url = parseShopUrlState(new URLSearchParams(params.toString()), {
    sort: shopConfig.catalog.defaultSort,
    view: shopConfig.catalog.defaultViewMode,
  });
  const isHome =
    !url.all &&
    search.trim() === "" &&
    activeFilterCount === 0 &&
    (!params.has("sort") || url.sort === shopConfig.catalog.defaultSort) &&
    (!params.has("view") || url.view === shopConfig.catalog.defaultViewMode);
  const hasProducts = filteredProducts.length > 0;

  if (!catalogReady) {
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
      {status === "offline" && <OfflineBanner />}

      <ShopHeader showHome={!isHome} />

      {isHome && !(status === "error" && !hasProducts) ? (
        <ShopHome />
      ) : (
      <section className="py-5 pb-24 md:py-12 lg:pb-12">
        <Container size="wide">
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
