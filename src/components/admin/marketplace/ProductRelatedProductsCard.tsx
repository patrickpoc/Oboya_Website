"use client";

import Image from "next/image";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { ProductSearchAutocomplete } from "@/components/admin/marketplace/bulk-update/ProductSearchAutocomplete";
import { RegistrationSection } from "@/components/admin/marketplace/RegistrationSection";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAdminLocale } from "@/contexts/AdminLocaleContext";
import type { BulkSkuSearchHit } from "@/lib/cms/bulk-update/search-products";
import { displayProductName } from "@/lib/cms/bulk-update/search-products";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import { resolveCatalogPrice } from "@/lib/shop/color-variants";
import { formatShopPrice } from "@/lib/shop/format-price";
import { pickLocalizedLabel } from "@/lib/shop/localized-label";
import { normalizeRelatedFilters, productCategoryIds } from "@/lib/shop/product-taxonomy";
import {
  DEFAULT_RELATED_LIMIT,
  MAX_MANUAL_RELATED_PRODUCTS,
  resolveRelatedProducts,
} from "@/lib/shop/related-products";
import { getEffectiveSaleMode } from "@/lib/shop/sale-mode";
import type {
  CurrencyCode,
  RelatedFilters,
  ShopCategory,
  ShopFilterGroup,
  ShopFilterOptions,
} from "@/lib/shop/types";
import { cn } from "@/lib/utils";

type RelatedMode = RelatedFilters["mode"];
const MODES: RelatedMode[] = ["auto", "custom", "off"];

interface ProductRelatedProductsCardProps {
  product: CmsProduct;
  categories: ShopCategory[];
  filterGroups: ShopFilterGroup[];
  filterOptions: ShopFilterOptions;
  currencies: string[];
  loading?: boolean;
  onUpdate: (patch: Partial<CmsProduct>) => void;
}

function toggle(list: string[] | undefined, id: string): string[] {
  const current = list ?? [];
  return current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "rounded-full border px-2.5 py-1 text-xs transition-colors",
        active
          ? "border-oboya-blue bg-oboya-blue text-white"
          : "border-border/70 bg-white text-oboya-blue-dark hover:border-oboya-blue/50 hover:bg-oboya-soft-white"
      )}
    >
      {children}
    </button>
  );
}

export function ProductRelatedProductsCard({
  product,
  categories,
  filterGroups,
  filterOptions,
  currencies,
  loading = false,
  onUpdate,
}: ProductRelatedProductsCardProps) {
  const t = useTranslations("admin.products.editor");
  const { locale } = useAdminLocale();
  const [allProducts, setAllProducts] = useState<CmsProduct[]>([]);
  const [listState, setListState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/cms/products?includeDeleted=1&fields=list", {
          cache: "no-store",
        });
        if (!response.ok) throw new Error("failed");
        const data = (await response.json()) as CmsProduct[];
        if (cancelled) return;
        setAllProducts(Array.isArray(data) ? data.filter((item) => !item.deletedAt) : []);
        setListState("ready");
      } catch {
        if (!cancelled) setListState("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const currency = currencies[0] ?? "USD";
  const byId = useMemo(() => new Map(allProducts.map((item) => [item.id, item])), [allProducts]);
  const relatedProductIds = product.relatedProductIds;
  const manualIds = useMemo(() => relatedProductIds ?? [], [relatedProductIds]);
  const filters: RelatedFilters = normalizeRelatedFilters(product.relatedFilters) ?? { mode: "auto" };
  const mode = filters.mode;
  const excludeIds = useMemo(() => new Set([product.id, ...manualIds]), [product.id, manualIds]);
  const manualFull = manualIds.length >= MAX_MANUAL_RELATED_PRODUCTS;

  const categoryLabel = (id: string) => {
    const category = categories.find((item) => item.id === id);
    return category ? pickLocalizedLabel(locale, category.name, category.nameI18n) : id;
  };

  const preview = useMemo(
    () =>
      resolveRelatedProducts(product, allProducts, {
        limit: DEFAULT_RELATED_LIMIT,
        currency: currency as CurrencyCode,
      }),
    [product, allProducts, currency]
  );

  const setManualIds = (relatedProductIds: string[]) => onUpdate({ relatedProductIds });
  const setFilters = (next: RelatedFilters) => onUpdate({ relatedFilters: next });
  const setMode = (nextMode: RelatedMode) => {
    if (nextMode === "custom") {
      setFilters({
        mode: "custom",
        categoryIds: filters.categoryIds ?? productCategoryIds(product),
        subcategoryIds: filters.subcategoryIds ?? [],
        filterOptionIds: filters.filterOptionIds ?? {},
      });
      return;
    }
    // auto is the default; store null so legacy rows and new ones look the same.
    onUpdate({ relatedFilters: nextMode === "auto" ? null : { mode: "off" } });
  };

  const addFromHit = (hit: BulkSkuSearchHit) => {
    const id = hit.product.id;
    if (id === product.id || manualIds.includes(id) || manualFull) return;
    setManualIds([...manualIds, id]);
  };
  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= manualIds.length) return;
    const next = [...manualIds];
    [next[index], next[target]] = [next[target], next[index]];
    setManualIds(next);
  };

  const describe = (item: CmsProduct) => {
    const category = categoryLabel(productCategoryIds(item)[0] ?? item.categoryId);
    const price =
      getEffectiveSaleMode(item) === "quote"
        ? t("relatedOnDemand")
        : resolveCatalogPrice(item, currency as CurrencyCode) > 0
          ? formatShopPrice(resolveCatalogPrice(item, currency as CurrencyCode), currency)
          : t("relatedNoPrice");
    return { category, price };
  };

  const statusBadge = (item: CmsProduct) =>
    item.status === "published" ? (
      <Badge className="bg-oboya-green text-white">{t("published")}</Badge>
    ) : (
      <Badge variant="outline">{t("draft")}</Badge>
    );

  return (
    <Card>
      <CardHeader className="pb-4">
        <CardTitle>{t("relatedTitle")}</CardTitle>
        <CardDescription>{t("relatedDescription")}</CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        <RegistrationSection
          title={t("relatedManualTitle")}
          description={t("relatedManualHint", { max: MAX_MANUAL_RELATED_PRODUCTS })}
          isFirst
        >
          <div className="space-y-3 rounded-lg bg-muted/30 p-4">
            <ProductSearchAutocomplete
              products={allProducts}
              excludeIds={excludeIds}
              disabled={manualFull || listState !== "ready"}
              onSelect={addFromHit}
              preferredLocale={locale}
              includeVariants={false}
              labels={{
                placeholder: t("relatedSearchPlaceholder"),
                disabledPlaceholder:
                  listState === "ready"
                    ? t("relatedMaxReached", { max: MAX_MANUAL_RELATED_PRODUCTS })
                    : t("relatedLoadingProducts"),
                empty: t("relatedNoResults"),
              }}
              renderMeta={(hit) => {
                const { category, price } = describe(hit.product);
                return (
                  <p className="truncate text-[11px] text-muted-foreground">
                    {[category, hit.product.status === "published" ? t("published") : t("draft"), price]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                );
              }}
            />
            {listState === "error" ? (
              <p className="text-xs text-destructive">{t("relatedLoadFailed")}</p>
            ) : null}

            {manualIds.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t("relatedManualEmpty")}</p>
            ) : (
              <ol className="space-y-2">
                {manualIds.map((id, index) => {
                  const item = byId.get(id);
                  const meta = item ? describe(item) : null;
                  return (
                    <li
                      key={id}
                      className="flex items-center gap-3 rounded-lg border border-border/60 bg-white p-2"
                    >
                      <span className="w-5 text-center text-xs tabular-nums text-muted-foreground">
                        {index + 1}
                      </span>
                      <div className="relative size-12 shrink-0 overflow-hidden rounded-md bg-muted">
                        {item?.images?.[0] ? (
                          <Image
                            src={item.images[0]}
                            alt=""
                            fill
                            unoptimized
                            className="object-cover"
                            sizes="48px"
                          />
                        ) : null}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-oboya-blue-dark">
                          {item ? displayProductName(item, locale) : id}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {item
                            ? [item.sku, meta?.category, meta?.price].filter(Boolean).join(" · ")
                            : listState === "ready"
                              ? t("relatedUnknownProduct")
                              : t("relatedLoadingProducts")}
                        </p>
                      </div>
                      {item ? statusBadge(item) : null}
                      <div className="flex shrink-0 items-center gap-0.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          disabled={index === 0}
                          onClick={() => move(index, -1)}
                          aria-label={t("relatedMoveUp")}
                        >
                          <ArrowUp className="size-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          disabled={index === manualIds.length - 1}
                          onClick={() => move(index, 1)}
                          aria-label={t("relatedMoveDown")}
                        >
                          <ArrowDown className="size-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => setManualIds(manualIds.filter((other) => other !== id))}
                          aria-label={t("relatedRemove")}
                        >
                          <X className="size-4" />
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
            <p className="text-right text-[11px] text-muted-foreground">
              {t("relatedManualCount", { count: manualIds.length, max: MAX_MANUAL_RELATED_PRODUCTS })}
            </p>
          </div>
        </RegistrationSection>

        <RegistrationSection title={t("relatedAutoTitle")} description={t("relatedAutoHint")}>
          <div className="space-y-4 rounded-lg bg-muted/30 p-4">
            <div
              role="radiogroup"
              aria-label={t("relatedAutoTitle")}
              className="grid gap-2 sm:grid-cols-3"
            >
              {MODES.map((candidate) => {
                const active = mode === candidate;
                return (
                  <button
                    key={candidate}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setMode(candidate)}
                    className={cn(
                      "rounded-lg border p-3 text-left transition-colors",
                      active
                        ? "border-oboya-blue bg-white shadow-sm ring-1 ring-oboya-blue"
                        : "border-border/60 bg-white/60 hover:border-oboya-blue/40"
                    )}
                  >
                    <span className="block text-sm font-medium text-oboya-blue-dark">
                      {t(`relatedMode_${candidate}`)}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {t(`relatedModeHint_${candidate}`)}
                    </span>
                  </button>
                );
              })}
            </div>

            {mode === "custom" ? (
              <div className="space-y-4">
                <p className="text-xs text-muted-foreground">{t("relatedCustomRule")}</p>

                <div className="space-y-2">
                  <p className="text-xs font-medium text-oboya-blue-dark">{t("relatedCategories")}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {loading && categories.length === 0 ? (
                      <span className="text-xs text-muted-foreground">{t("relatedLoadingProducts")}</span>
                    ) : null}
                    {categories.map((category) => (
                      <Chip
                        key={category.id}
                        active={(filters.categoryIds ?? []).includes(category.id)}
                        onClick={() =>
                          setFilters({ ...filters, categoryIds: toggle(filters.categoryIds, category.id) })
                        }
                      >
                        {pickLocalizedLabel(locale, category.name, category.nameI18n)}
                      </Chip>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-medium text-oboya-blue-dark">{t("relatedSubcategories")}</p>
                  <div className="space-y-2">
                    {categories
                      .filter((category) => category.subcategories.length > 0)
                      .map((category) => (
                        <div key={category.id} className="flex flex-wrap items-center gap-1.5">
                          <span className="mr-1 text-[11px] uppercase tracking-wide text-muted-foreground">
                            {pickLocalizedLabel(locale, category.name, category.nameI18n)}
                          </span>
                          {category.subcategories.map((sub) => (
                            <Chip
                              key={sub.id}
                              active={(filters.subcategoryIds ?? []).includes(sub.id)}
                              onClick={() =>
                                setFilters({
                                  ...filters,
                                  subcategoryIds: toggle(filters.subcategoryIds, sub.id),
                                })
                              }
                            >
                              {pickLocalizedLabel(locale, sub.name, sub.nameI18n)}
                            </Chip>
                          ))}
                        </div>
                      ))}
                  </div>
                </div>

                {filterGroups.length > 0 ? (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-oboya-blue-dark">{t("relatedFilterOptions")}</p>
                    <div className="space-y-2">
                      {filterGroups.map((group) => {
                        const options = filterOptions[group.id] ?? [];
                        if (options.length === 0) return null;
                        const selected = filters.filterOptionIds?.[group.id] ?? [];
                        return (
                          <div key={group.id} className="flex flex-wrap items-center gap-1.5">
                            <span className="mr-1 text-[11px] uppercase tracking-wide text-muted-foreground">
                              {pickLocalizedLabel(locale, group.name, group.nameI18n)}
                            </span>
                            {options.map((option) => (
                              <Chip
                                key={option.id}
                                active={selected.includes(option.id)}
                                onClick={() => {
                                  const next = { ...(filters.filterOptionIds ?? {}) };
                                  const list = toggle(selected, option.id);
                                  if (list.length > 0) next[group.id] = list;
                                  else delete next[group.id];
                                  setFilters({ ...filters, filterOptionIds: next });
                                }}
                              >
                                {pickLocalizedLabel(locale, option.name, option.nameI18n)}
                              </Chip>
                            ))}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </RegistrationSection>

        <RegistrationSection
          title={t("relatedPreviewTitle")}
          description={t("relatedPreviewHint", { count: DEFAULT_RELATED_LIMIT })}
        >
          {listState !== "ready" ? (
            <p className="text-xs text-muted-foreground">
              {listState === "error" ? t("relatedLoadFailed") : t("relatedLoadingProducts")}
            </p>
          ) : preview.length === 0 ? (
            <p className="text-xs text-muted-foreground">{t("relatedPreviewEmpty")}</p>
          ) : (
            <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {preview.map((entry, index) => {
                const item = entry.product as CmsProduct;
                const meta = describe(item);
                return (
                  <li
                    key={item.id}
                    className="flex flex-col gap-1.5 rounded-lg border border-border/60 bg-white p-2"
                  >
                    <div className="relative aspect-[5/4] overflow-hidden rounded-md bg-muted">
                      {item.images?.[0] ? (
                        <Image
                          src={item.images[0]}
                          alt=""
                          fill
                          unoptimized
                          className="object-cover"
                          sizes="160px"
                        />
                      ) : null}
                      <span className="absolute top-1 left-1 rounded-full bg-white/90 px-1.5 text-[10px] font-medium text-oboya-blue-dark">
                        {index + 1}
                      </span>
                      <Badge
                        className={cn(
                          "absolute top-1 right-1",
                          entry.source === "manual"
                            ? "bg-oboya-orange text-white"
                            : "bg-oboya-blue-light text-white"
                        )}
                      >
                        {entry.source === "manual" ? t("relatedSourceManual") : t("relatedSourceAuto")}
                      </Badge>
                    </div>
                    <p className="line-clamp-2 text-xs font-medium leading-snug text-oboya-blue-dark">
                      {displayProductName(item, locale)}
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {[item.sku, meta.price].join(" · ")}
                    </p>
                  </li>
                );
              })}
            </ol>
          )}
        </RegistrationSection>
      </CardContent>
    </Card>
  );
}
