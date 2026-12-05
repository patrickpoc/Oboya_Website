"use client";

import Image from "next/image";
import { X } from "lucide-react";
import { useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Container } from "@/components/ui/container";
import { buttonVariants } from "@/components/ui/button";
import { TITLE_CLASS, BODY_CLASS } from "@/components/ui/typography";
import { useShop } from "@/contexts/ShopContext";
import { ShopHeader } from "@/components/shop/header/ShopHeader";
import { ShopOverlays } from "@/components/shop/ShopOverlays";
import { CatalogLoading } from "@/components/shop/states/ShopStateViews";
import { getCategoryById } from "@/lib/shop/catalog";
import { alignSpecs, COMPARE_MAX, useCompare } from "@/lib/shop/compare";
import { resolveCatalogPrice, resolveVariantImage } from "@/lib/shop/color-variants";
import { formatShopPrice } from "@/lib/shop/format-price";
import { needsUnoptimized } from "@/lib/shop/image-host";
import { pickLocalizedLabel } from "@/lib/shop/localized-label";
import { getEffectiveSaleMode } from "@/lib/shop/sale-mode";
import { useProductName } from "@/lib/shop/use-product-name";
import type { ShopProduct } from "@/lib/shop/types";

const LABEL_CELL =
  "sticky left-0 z-10 w-32 min-w-32 bg-oboya-soft-white px-3 py-3 text-left align-top text-xs font-semibold text-oboya-blue-dark sm:w-44 sm:min-w-44 sm:text-sm";
const VALUE_CELL = "min-w-[11rem] border-l border-border/60 px-3 py-3 align-top text-sm text-oboya-blue-dark";

export function ComparePageContent() {
  const t = useTranslations("shop");
  const locale = useLocale();
  const getProductName = useProductName();
  const { catalogReady, getProductById, displayCurrency, isAllCountries } = useShop();
  const { ids, remove, clear } = useCompare();

  const products = useMemo(
    () =>
      catalogReady
        ? ids.map((id) => getProductById(id)).filter((product): product is ShopProduct => Boolean(product))
        : [],
    [catalogReady, ids, getProductById]
  );
  const specRows = useMemo(() => alignSpecs(products), [products]);

  const priceOf = (product: ShopProduct) => {
    if (getEffectiveSaleMode(product) === "quote") return t("compare.saleModeQuote");
    const price = displayCurrency ? resolveCatalogPrice(product, displayCurrency) : 0;
    if (price > 0 && displayCurrency) return formatShopPrice(price, displayCurrency);
    return isAllCountries ? t("localPriceOnly") : t("compare.noValue");
  };
  const categoryOf = (product: ShopProduct) => {
    const category = getCategoryById(product.categoryId);
    return category ? pickLocalizedLabel(locale, category.name, category.nameI18n) : t("compare.noValue");
  };

  const rows: Array<{ key: string; label: string; cell: (product: ShopProduct) => string }> = [
    { key: "price", label: t("compare.rowPrice"), cell: priceOf },
    { key: "moq", label: t("compare.rowMoq"), cell: (p) => String(p.moq) },
    {
      key: "mode",
      label: t("compare.rowSaleMode"),
      cell: (p) =>
        getEffectiveSaleMode(p) === "quote" ? t("compare.saleModeQuote") : t("compare.saleModeStock"),
    },
    { key: "category", label: t("compare.rowCategory"), cell: categoryOf },
    { key: "sku", label: t("compare.rowSku"), cell: (p) => p.sku },
  ];

  return (
    <>
      <ShopHeader />
      <section className="py-8 md:py-12" aria-labelledby="compare-title">
        <Container size="wide">
          {!catalogReady ? (
            <CatalogLoading />
          ) : (
            <>
              <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
                <div className="min-w-0">
                  <h1 id="compare-title" className={`${TITLE_CLASS} text-oboya-blue-dark`}>
                    {t("compare.title")}
                  </h1>
                  <p className={`${BODY_CLASS} mt-2 text-oboya-blue-dark/70`} aria-live="polite">
                    {t("compare.count", { count: products.length, max: COMPARE_MAX })}
                  </p>
                </div>
                {products.length > 0 ? (
                  <button
                    type="button"
                    onClick={clear}
                    className={buttonVariants({ variant: "outline", className: "h-11 rounded-full px-5" })}
                  >
                    {t("compare.clearAll")}
                  </button>
                ) : null}
              </div>

              {products.length === 0 ? (
                <div className="flex flex-col items-center rounded-xl border border-border/60 bg-white px-6 py-16 text-center">
                  <p className={`${BODY_CLASS} max-w-md text-oboya-blue-dark/70`}>
                    {t("compare.empty", { max: COMPARE_MAX })}
                  </p>
                  <Link
                    href="/shop?all=1"
                    className={buttonVariants({ className: "mt-6 h-11 rounded-full bg-oboya-green px-6 text-white hover:bg-oboya-green/90" })}
                  >
                    {t("compare.browse")}
                  </Link>
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto rounded-xl border border-border/60 bg-white">
                    <table className="w-full border-collapse">
                      <caption className="sr-only">{t("compare.title")}</caption>
                      <thead>
                        <tr>
                          <td className={LABEL_CELL} />
                          {products.map((product) => {
                            const name = getProductName(product);
                            const image = resolveVariantImage(product, null);
                            return (
                              <th key={product.id} scope="col" className={`${VALUE_CELL} font-normal`}>
                                <div className="flex items-start justify-between gap-2">
                                  <Link
                                    href={`/shop/products/${encodeURIComponent(product.sku || product.id)}`}
                                    className="block min-w-0 flex-1 rounded-md focus-visible:ring-2 focus-visible:ring-oboya-blue/40 focus-visible:outline-none"
                                  >
                                    <span className="relative block aspect-square w-full max-w-32 overflow-hidden rounded-lg bg-oboya-soft-white">
                                      <Image
                                        src={image}
                                        alt=""
                                        fill
                                        sizes="128px"
                                        unoptimized={needsUnoptimized(image)}
                                        className="object-contain p-2"
                                      />
                                    </span>
                                    <span className="mt-2 block text-sm font-semibold text-oboya-blue hover:underline">
                                      {name}
                                    </span>
                                  </Link>
                                  <button
                                    type="button"
                                    onClick={() => remove(product.id)}
                                    aria-label={t("compare.remove", { name })}
                                    className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-oboya-soft-white hover:text-oboya-blue-dark focus-visible:ring-2 focus-visible:ring-oboya-blue/40 focus-visible:outline-none"
                                  >
                                    <X className="size-4" aria-hidden />
                                  </button>
                                </div>
                              </th>
                            );
                          })}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {rows.map((row) => (
                          <tr key={row.key}>
                            <th scope="row" className={LABEL_CELL}>
                              {row.label}
                            </th>
                            {products.map((product) => (
                              <td key={product.id} className={VALUE_CELL}>
                                {row.cell(product)}
                              </td>
                            ))}
                          </tr>
                        ))}
                        {specRows.length > 0 ? (
                          <tr>
                            <th scope="rowgroup" colSpan={products.length + 1} className="sticky left-0 bg-oboya-blue-dark px-3 py-2 text-left text-xs font-semibold tracking-wide text-white uppercase">
                              {t("compare.specsHeading")}
                            </th>
                          </tr>
                        ) : null}
                        {specRows.map((row) => (
                          <tr key={`spec-${row.label}`}>
                            <th scope="row" className={LABEL_CELL}>
                              {row.label}
                            </th>
                            {row.values.map((value, index) => (
                              <td key={products[index].id} className={VALUE_CELL}>
                                {value || t("compare.noValue")}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {products.length < COMPARE_MAX ? (
                    <p className="mt-4 text-sm text-muted-foreground">
                      {t("compare.addMore", { count: COMPARE_MAX - products.length })}
                    </p>
                  ) : null}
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
