"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Container } from "@/components/ui/container";
import { buttonVariants } from "@/components/ui/button";
import { TITLE_CLASS, BODY_CLASS } from "@/components/ui/typography";
import { useShop } from "@/contexts/ShopContext";
import { ProductCard } from "@/components/shop/catalog/ProductCard";
import { ShopHeader } from "@/components/shop/header/ShopHeader";
import { ShopOverlays } from "@/components/shop/ShopOverlays";
import { CatalogLoading } from "@/components/shop/states/ShopStateViews";
import { useFavorites } from "@/lib/shop/favorites";
import { ALL_COUNTRIES_CURRENCY } from "@/lib/shop/market";
import type { ShopProduct } from "@/lib/shop/types";

export function FavoritesPageContent() {
  const t = useTranslations("shop");
  const {
    catalogReady,
    getProductById,
    displayCurrency,
    isAllCountries,
    openAddToQuoteDialog,
    shopConfig,
  } = useShop();
  const { ids, clear } = useFavorites();
  const rfqEnabled = shopConfig.rfq.enabled;
  const currency = displayCurrency ?? ALL_COUNTRIES_CURRENCY;

  const products = catalogReady
    ? ids
        .map((id) => getProductById(id))
        .filter((product): product is ShopProduct => Boolean(product))
    : [];

  return (
    <>
      <ShopHeader />
      <section className="py-5 md:py-12" aria-labelledby="favorites-title">
        <Container size="wide">
          {!catalogReady ? (
            <CatalogLoading />
          ) : (
            <>
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3 md:mb-6">
                <div className="min-w-0">
                  <h1
                    id="favorites-title"
                    className={`${TITLE_CLASS} text-oboya-blue-dark`}
                  >
                    {t("favorites.title")}
                  </h1>
                  <p
                    className={`${BODY_CLASS} mt-2 text-oboya-blue-dark/70`}
                    aria-live="polite"
                  >
                    {t("favorites.count", { count: products.length })}
                  </p>
                </div>
                {products.length > 0 ? (
                  <button
                    type="button"
                    onClick={clear}
                    className={buttonVariants({
                      variant: "outline",
                      className: "h-11 rounded-full px-5",
                    })}
                  >
                    {t("favorites.clearAll")}
                  </button>
                ) : null}
              </div>

              {products.length === 0 ? (
                <div className="flex flex-col items-center rounded-xl border border-border/60 bg-white px-6 py-16 text-center">
                  <p
                    className={`${BODY_CLASS} max-w-md text-oboya-blue-dark/70`}
                  >
                    {t("favorites.empty")}
                  </p>
                  <Link
                    href="/shop"
                    className={buttonVariants({
                      className:
                        "mt-6 h-11 rounded-full bg-oboya-green px-6 text-oboya-blue-dark hover:bg-oboya-green/90",
                    })}
                  >
                    {t("favorites.browse")}
                  </Link>
                </div>
              ) : (
                <>
                  <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 lg:gap-4 xl:gap-5">
                    {products.map((product) => (
                      <li key={product.id} className="grid">
                        <ProductCard
                          Heading="h2"
                          product={product}
                          currency={currency}
                          allCountries={isAllCountries}
                          viewMode="grid"
                          onAddToQuote={
                            rfqEnabled
                              ? (variantId) =>
                                  openAddToQuoteDialog(product.id, variantId)
                              : undefined
                          }
                        />
                      </li>
                    ))}
                  </ul>
                  <p className="mt-6 text-xs text-muted-foreground">
                    {t("favorites.localNote")}
                  </p>
                </>
              )}
            </>
          )}
        </Container>
      </section>
      <ShopOverlays />
    </>
  );
}
