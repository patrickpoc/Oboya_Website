"use client";

import Image from "next/image";
import { X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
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
import { useProductDescription } from "@/lib/shop/use-product-description";
import { ProductDescriptionContent } from "@/components/shop/product/ProductDescriptionContent";
import type { ShopProduct } from "@/lib/shop/types";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";

type DescriptionFields = Pick<CmsProduct, "shortDescription" | "description" | "specs">;

/** The client catalog is lightweight (no descriptions): fetch them per compared product. */
function useCompareDescriptions(ids: readonly string[]) {
  const [map, setMap] = useState<Record<string, DescriptionFields | null>>({});
  const key = ids.join("|");
  useEffect(() => {
    let cancelled = false;
    const missing = key.split("|").filter((id) => id && !(id in map));
    if (missing.length === 0) return;
    Promise.all(
      missing.map(async (id) => {
        try {
          const response = await fetch(`/api/shop/products/${encodeURIComponent(id)}`);
          if (!response.ok) return [id, null] as const;
          const product = (await response.json()) as CmsProduct;
          return [id, { shortDescription: product.shortDescription, description: product.description, specs: product.specs }] as const;
        } catch {
          return [id, null] as const;
        }
      })
    ).then((entries) => {
      if (!cancelled) setMap((prev) => ({ ...prev, ...Object.fromEntries(entries) }));
    });
    return () => {
      cancelled = true;
    };
  }, [key, map]);
  return map;
}

const LABEL_CELL =
  "sticky left-0 z-10 w-32 min-w-32 bg-oboya-soft-white px-3 py-3 text-left align-top text-xs font-semibold text-oboya-blue-dark sm:w-44 sm:min-w-44 sm:text-sm";
const VALUE_CELL = "min-w-[11rem] border-l border-border/60 px-3 py-3 align-top text-sm text-oboya-blue-dark";

export function ComparePageContent() {
  const t = useTranslations("shop");
  const locale = useLocale();
  const getProductName = useProductName();
  const { catalogReady, getProductById, displayCurrency, isAllCountries } = useShop();
  const { ids, remove, clear } = useCompare();
  const { getDescriptionHtml, getExcerpt } = useProductDescription();
  const descriptions = useCompareDescriptions(ids);

  const products = useMemo(
    () =>
      catalogReady
        ? ids.map((id) => getProductById(id)).filter((product): product is ShopProduct => Boolean(product))
        : [],
    [catalogReady, ids, getProductById]
  );
  const specRows = useMemo(
    () => alignSpecs(products.map((product) => ({ specs: descriptions[product.id]?.specs ?? product.specs ?? [] }))),
    [products, descriptions]
  );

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
      <section className="py-5 md:py-12" aria-labelledby="compare-title">
        <Container size="wide">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3 md:mb-6">
            <div className="min-w-0">
              <h1 id="compare-title" className={`${TITLE_CLASS} text-oboya-blue-dark`}>
                {t("compare.title")}
              </h1>
              {catalogReady ? (
                <p className={`${BODY_CLASS} mt-2 text-oboya-blue-dark/70`} aria-live="polite">
                  {t("compare.count", { count: products.length, max: COMPARE_MAX })}
                </p>
              ) : null}
            </div>
            {catalogReady && products.length > 0 ? (
                  <button
                    type="button"
                    onClick={clear}
                    className={buttonVariants({ variant: "outline", className: "h-11 rounded-full px-5" })}
                  >
                    {t("compare.clearAll")}
                  </button>
                ) : null}
          </div>

          {!catalogReady ? (
            <CatalogLoading />
          ) : (
            <>
              {products.length === 0 ? (
                <div className="flex flex-col items-center rounded-xl border border-border/60 bg-white px-6 py-16 text-center">
                  <p className={`${BODY_CLASS} max-w-md text-oboya-blue-dark/70`}>
                    {t("compare.empty", { max: COMPARE_MAX })}
                  </p>
                  <Link
                    href="/shop?all=1"
                    className={buttonVariants({ className: "mt-6 h-11 rounded-full bg-oboya-green px-6 text-oboya-blue-dark hover:bg-oboya-green/90" })}
                  >
                    {t("compare.browse")}
                  </Link>
                </div>
              ) : (
                <>
                  <ul className="space-y-4 md:hidden">
                    {products.map((product) => {
                      const name = getProductName(product);
                      const image = resolveVariantImage(product, null);
                      const description = descriptions[product.id];
                      const loaded = product.id in descriptions;
                      const excerpt = loaded
                        ? getExcerpt({ shortDescription: description?.shortDescription, description: description?.description })
                        : "";
                      const fullHtml = description?.description ? getDescriptionHtml(description.description) : "";
                      const facts: Array<[string, string]> = [
                        ...rows.map((row): [string, string] => [row.label, row.cell(product)]),
                        [t("compare.rowShortDescription"), loaded ? excerpt || t("compare.noValue") : "…"],
                        ...specRows.map((row): [string, string] => [
                          row.label,
                          row.values[products.indexOf(product)] || t("compare.noValue"),
                        ]),
                      ];
                      return (
                        <li key={product.id} className="overflow-hidden rounded-xl border border-border/60 bg-white">
                          <div className="flex items-start gap-3 p-3">
                            <Link
                              href={`/shop/products/${encodeURIComponent(product.sku || product.id)}`}
                              className="flex min-w-0 flex-1 items-center gap-3 rounded-md focus-visible:ring-2 focus-visible:ring-oboya-blue/40 focus-visible:outline-none"
                            >
                              <span className="relative block size-20 shrink-0 overflow-hidden rounded-lg bg-oboya-soft-white">
                                <Image
                                  src={image}
                                  alt=""
                                  fill
                                  sizes="80px"
                                  unoptimized={needsUnoptimized(image)}
                                  className="object-contain p-1.5"
                                />
                              </span>
                              <span className="min-w-0 text-sm font-semibold text-oboya-blue">{name}</span>
                            </Link>
                            <button
                              type="button"
                              onClick={() => remove(product.id)}
                              aria-label={t("compare.remove", { name })}
                              className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-oboya-soft-white focus-visible:ring-2 focus-visible:ring-oboya-blue/40 focus-visible:outline-none"
                            >
                              <X className="size-4" aria-hidden />
                            </button>
                          </div>
                          <dl className="divide-y divide-border/60 border-t border-border/60 text-sm">
                            {facts.map(([label, value]) => (
                              <div key={label} className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3 px-3 py-2.5">
                                <dt className="text-xs font-semibold break-words text-oboya-blue-dark [hyphens:auto]">{label}</dt>
                                <dd className="min-w-0 break-words text-oboya-blue-dark">{value}</dd>
                              </div>
                            ))}
                          </dl>
                          {fullHtml.trim() ? (
                            <details className="border-t border-border/60 px-3 py-2.5 text-sm">
                              <summary className="flex min-h-11 cursor-pointer items-center text-xs font-semibold text-oboya-blue-dark">
                                {t("compare.rowFullDescription")}
                              </summary>
                              <div className="max-h-80 overflow-y-auto overscroll-contain [&_img]:max-w-full">
                                <ProductDescriptionContent html={fullHtml} fallbackHtml={description?.description?.en} title="" />
                              </div>
                            </details>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                  <div className="hidden overflow-x-auto rounded-xl border border-border/60 bg-white md:block">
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
                        <tr>
                          <th scope="row" className={LABEL_CELL}>
                            {t("compare.rowShortDescription")}
                          </th>
                          {products.map((product) => (
                            <td key={product.id} className={`${VALUE_CELL} leading-relaxed text-oboya-blue-dark/80`}>
                              {!(product.id in descriptions)
                                ? "…"
                                : getExcerpt({
                                    shortDescription: descriptions[product.id]?.shortDescription,
                                    description: descriptions[product.id]?.description,
                                  }) || t("compare.noValue")}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <th scope="row" className={LABEL_CELL}>
                            {t("compare.rowFullDescription")}
                          </th>
                          {products.map((product) => {
                            const full = descriptions[product.id]?.description;
                            const html = full ? getDescriptionHtml(full) : "";
                            return (
                              <td key={product.id} className={VALUE_CELL}>
                                {!(product.id in descriptions) ? (
                                  "…"
                                ) : html.trim() ? (
                                  <div className="max-h-80 overflow-y-auto overscroll-contain pr-1 text-sm [&_img]:max-w-full">
                                    <ProductDescriptionContent html={html} fallbackHtml={full?.en} title="" />
                                  </div>
                                ) : (
                                  t("compare.noValue")
                                )}
                              </td>
                            );
                          })}
                        </tr>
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
