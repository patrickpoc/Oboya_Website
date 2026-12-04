"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import type { BulkTextField } from "@/lib/cms/bulk-update/diff";
import Image from "next/image";
import { ChevronDown, ChevronRight, X } from "lucide-react";
import { BulkPriceInput } from "@/components/admin/marketplace/bulk-update/BulkPriceInput";
import { PRODUCT_EDITOR_SELECT_CLASS } from "@/components/admin/marketplace/product-editor.constants";
import {
  BulkContentCells,
  BulkContentHeaders,
} from "@/components/admin/marketplace/bulk-update/BulkContentCells";
import { CellShell } from "@/components/admin/marketplace/bulk-update/BulkCellShell";
import { BulkVariantImageInput } from "@/components/admin/marketplace/bulk-update/BulkVariantImageInput";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  categoryOptions,
  filterOptionLabels,
  marketOptions,
  resolveCatalogDisplayName,
  subcategoryOptions,
  withCurrentLabeledOption,
  withCurrentLabeledOptions,
} from "@/lib/cms/bulk-update/display-labels";
import { BULK_FIELD_LABELS } from "@/lib/cms/bulk-update/field-labels";
import { displayProductName } from "@/lib/cms/bulk-update/search-products";
import { issuesForProduct } from "@/lib/cms/bulk-update/validate";
import { normalizeTaxonomy } from "@/lib/shop/product-taxonomy";
import { PRODUCT_BOOST_MAX, PRODUCT_BOOST_MIN } from "@/lib/shop/boost";
import type {
  BulkProductPatch,
  BulkUpdateCatalog,
  BulkValidationIssue,
  BulkWorkspaceRow,
} from "@/lib/cms/bulk-update/types";
import {
  formatPriceInput,
  type PriceCurrencyHint,
} from "@/lib/cms/parse-price";
import { cn } from "@/lib/utils";

function formatPricePlaceholder(
  value: number | null | undefined,
  currency: PriceCurrencyHint
) {
  const formatted = formatPriceInput(value, currency);
  return formatted || undefined;
}

type Props = {
  rows: BulkWorkspaceRow[];
  catalog: BulkUpdateCatalog;
  issues: BulkValidationIssue[];
  selectedIds: Set<string>;
  focusRowId?: string | null;
  preferredLocale?: string;
  onToggleSelect: (productId: string) => void;
  onToggleSelectAll: () => void;
  onRemove: (productId: string) => void;
  onPatch: (
    productId: string,
    patch: BulkProductPatch,
    variantId?: string | null
  ) => void;
  onSeedText: (productId: string, field: BulkTextField, value: string) => void;
};

/** @deprecated Import from `@/lib/cms/bulk-update/types` instead. */
export { BULK_UPDATE_MAX_PRODUCTS } from "@/lib/cms/bulk-update/types";

const TH =
  "whitespace-nowrap px-3 py-2.5 text-left text-[11px] font-medium uppercase tracking-wide text-oboya-blue-dark/70";
const TD = "border-b border-border/40 px-3 py-3 align-middle";
const CONTROL = "h-9 text-sm";
const STICKY_LEFT_CHECK =
  "sticky left-0 z-30 w-10 min-w-10 bg-oboya-soft-white";
const STICKY_LEFT_PRODUCT =
  "sticky left-10 z-30 min-w-[15rem] border-r border-border/70 bg-oboya-soft-white shadow-[6px_0_10px_-6px_rgba(1,32,63,0.14)]";
const STICKY_LEFT_CHECK_BODY =
  "sticky left-0 z-20 w-10 min-w-10 bg-white";
const STICKY_LEFT_PRODUCT_BODY =
  "sticky left-10 z-20 min-w-[15rem] border-r border-border/70 bg-white shadow-[6px_0_10px_-6px_rgba(1,32,63,0.14)]";
/** Opaque soft fill for sticky cells on child rows (must not use /40 — scroll content bleeds through). */
const STICKY_CHILD_BG = "bg-oboya-soft-white";
const STICKY_RIGHT_HEAD =
  "sticky right-0 z-30 w-12 bg-oboya-soft-white text-center shadow-[-6px_0_8px_-6px_rgba(1,32,63,0.12)]";
const STICKY_RIGHT_BODY =
  "sticky right-0 z-20 w-12 bg-white shadow-[-6px_0_8px_-6px_rgba(1,32,63,0.12)]";
const PRICE_CELL_SHELL = "min-w-[10.5rem]";
const FIELD_CELL_SHELL = "min-w-[9rem]";
const SELECT_CONTROL = cn(PRODUCT_EDITOR_SELECT_CLASS, CONTROL, "min-w-[9rem]");

function MultiSelectCell({
  options,
  values,
  onChange,
  disabled,
}: {
  options: Array<{ id: string; name: string }>;
  values: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("admin.products.bulk");
  return (
    <div
      className={cn(
        "max-h-28 min-w-[9rem] space-y-1 overflow-y-auto rounded-lg border border-input bg-background p-1.5",
        disabled && "pointer-events-none opacity-40"
      )}
    >
      {options.length === 0 ? (
        <p className="px-1 text-[11px] font-normal text-muted-foreground">{t("noOptions")}</p>
      ) : (
        options.map((option) => {
          const checked = values.includes(option.id);
          return (
            <label
              key={option.id}
              className="flex cursor-pointer items-center gap-1.5 text-[11px] font-normal leading-snug"
            >
              <input
                type="checkbox"
                className="size-3.5 shrink-0"
                checked={checked}
                disabled={disabled}
                onChange={() =>
                  onChange(
                    checked
                      ? values.filter((id) => id !== option.id)
                      : [...values, option.id]
                  )
                }
              />
              <span className="truncate">{option.name}</span>
            </label>
          );
        })
      )}
    </div>
  );
}

/** "+N" after the primary select when the product has more categories / subcategories. */
function MoreBadge({ names }: { names: string[] }) {
  if (names.length <= 1) return null;
  return (
    <span
      className="inline-flex rounded bg-oboya-blue/10 px-1.5 py-0.5 text-[10px] font-medium text-oboya-blue"
      title={names.join("; ")}
    >
      +{names.length - 1}
    </span>
  );
}

function DimmedDash() {
  return <span className="text-xs text-muted-foreground/50">—</span>;
}

export function BulkProductTable({
  rows,
  catalog,
  issues,
  selectedIds,
  focusRowId,
  preferredLocale = "en",
  onToggleSelect,
  onToggleSelectAll,
  onRemove,
  onPatch,
  onSeedText,
}: Props) {
  const t = useTranslations("admin.products.bulk");
  const tCommon = useTranslations("admin.common");
  const locale = preferredLocale;
  const productIds = Array.from(new Set(rows.map((row) => row.productId)));
  const allSelected =
    productIds.length > 0 && productIds.every((id) => selectedIds.has(id));
  const focusRef = useRef<HTMLTableRowElement | null>(null);
  const [localesExpanded, setLocalesExpanded] = useState(false);
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());

  const childCountByProduct = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of rows) {
      if (row.kind !== "variant") continue;
      counts.set(row.productId, (counts.get(row.productId) ?? 0) + 1);
    }
    return counts;
  }, [rows]);

  const visibleRows = useMemo(
    () =>
      rows.filter(
        (row) => row.kind === "parent" || !collapsedIds.has(row.productId)
      ),
    [rows, collapsedIds]
  );

  useEffect(() => {
    if (!focusRowId || !focusRef.current) return;
    focusRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [focusRowId]);

  useEffect(() => {
    if (!focusRowId) return;
    const focused = rows.find((row) => row.rowId === focusRowId);
    if (!focused || focused.kind !== "variant") return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- expand the parent row when a variant row receives focus
    setCollapsedIds((prev) => {
      if (!prev.has(focused.productId)) return prev;
      const next = new Set(prev);
      next.delete(focused.productId);
      return next;
    });
  }, [focusRowId, rows]);

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border/70 bg-white p-8 text-center text-sm font-normal text-muted-foreground">
        {t("emptyWorkspace")}
      </div>
    );
  }

  const parentSkuByProduct = new Map(
    rows
      .filter((row) => row.kind === "parent")
      .map((row) => [row.productId, row.pending.sku] as const)
  );

  function toggleCollapsed(productId: string) {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  }

  return (
    <div className="rounded-xl border border-border/60 bg-white">
      <div className="flex items-center justify-end border-b border-border/40 px-3 py-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="rounded-full"
          aria-expanded={localesExpanded}
          onClick={() => setLocalesExpanded((value) => !value)}
        >
          {localesExpanded ? t("hideLocaleColumns") : t("showLocaleColumns")}
        </Button>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-[5200px] w-full border-separate border-spacing-0 text-left text-sm">
          <thead className="bg-oboya-soft-white">
            <tr>
              <th className={cn(TH, STICKY_LEFT_CHECK, "border-b border-border/60")}>
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={onToggleSelectAll}
                  aria-label={t("selectAll")}
                  className="align-middle"
                />
              </th>
              <th className={cn(TH, STICKY_LEFT_PRODUCT, "border-b border-border/60")}>
                Product
              </th>
              <th className={cn(TH, "border-b border-border/60")}>{t("sku")}</th>
              <th className={cn(TH, "min-w-[5rem] border-b border-border/60")}>{BULK_FIELD_LABELS.moq}</th>
              <th className={cn(TH, "min-w-[10rem] border-b border-border/60")}>
                {BULK_FIELD_LABELS.categoryId}
              </th>
              <th className={cn(TH, "min-w-[10rem] border-b border-border/60")}>
                {BULK_FIELD_LABELS.subcategoryId}
              </th>
              <th className={cn(TH, "min-w-[10rem] border-b border-border/60")}>
                {BULK_FIELD_LABELS.application}
              </th>
              <th className={cn(TH, "min-w-[10rem] border-b border-border/60")}>
                {BULK_FIELD_LABELS.cultures}
              </th>
              <th className={cn(TH, "min-w-[10rem] border-b border-border/60")}>
                {BULK_FIELD_LABELS.certifications}
              </th>
              <th className={cn(TH, "min-w-[10rem] border-b border-border/60")}>
                {BULK_FIELD_LABELS.countryOfOrigin}
              </th>
              <th className={cn(TH, "min-w-[11rem] border-b border-border/60")}>
                {BULK_FIELD_LABELS.enabledCountries}
              </th>
              <th className={cn(TH, "min-w-[5rem] border-b border-border/60")}>
                {BULK_FIELD_LABELS.status}
              </th>
              <th className={cn(TH, "min-w-[8rem] border-b border-border/60")}>
                {BULK_FIELD_LABELS.saleMode}
              </th>
              <th
                className={cn(TH, "min-w-[5rem] border-b border-border/60")}
                title={t("boostHint")}
              >
                {BULK_FIELD_LABELS.boost}
              </th>
              <th className={cn(TH, "min-w-[11rem] border-b border-border/60")}>USD</th>
              <th className={cn(TH, "min-w-[11rem] border-b border-border/60")}>BRL</th>
              <th className={cn(TH, "min-w-[11rem] border-b border-border/60")}>EUR</th>
              <th className={cn(TH, "min-w-[9rem] border-b border-border/60")}>{t("colColorHex")}</th>
              <th className={cn(TH, "min-w-[10rem] border-b border-border/60")}>{t("colColorNameEn")}</th>
              <th className={cn(TH, "min-w-[10rem] border-b border-border/60")}>{t("colColorNamePt")}</th>
              <th className={cn(TH, "min-w-[10rem] border-b border-border/60")}>{t("colColorNameEs")}</th>
              <th className={cn(TH, "min-w-[10rem] border-b border-border/60")}>{t("colColorNameZh")}</th>
              <th className={cn(TH, "min-w-[16rem] border-b border-border/60")}>{t("colVariantImage")}</th>
              <th className={cn(TH, "min-w-[6rem] border-b border-border/60")}>{t("colSortOrder")}</th>
              <BulkContentHeaders expanded={localesExpanded} />
              <th
                className={cn(TH, STICKY_RIGHT_HEAD, "border-b border-border/60")}
                aria-label={tCommon("remove")}
              />
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => {
              const product = row.pending;
              const isParent = row.kind === "parent";
              const isQuote = product.saleMode === "quote";
              const variant = !isParent
                ? (product.colorVariants ?? []).find((item) => item.id === row.variantId)
                : null;
              const image = isParent
                ? product.images[0]
                : variant?.image || product.images[0];
              const markets = product.enabledCountries ?? product.availability ?? {};
              const enabledMarketCodes = Object.entries(markets)
                .filter(([, enabled]) => enabled)
                .map(([code]) => code);
              const parentSku = parentSkuByProduct.get(row.productId) || product.sku;
              const isFocused = focusRowId === row.rowId;
              const childCount = childCountByProduct.get(row.productId) ?? 0;
              const hasChildren = isParent && childCount > 0;
              const isCollapsed = collapsedIds.has(row.productId);

              return (
                <tr
                  key={row.rowId}
                  ref={isFocused ? focusRef : undefined}
                  className={cn(
                    !isParent && "bg-oboya-soft-white/40",
                    isFocused && "ring-2 ring-inset ring-oboya-blue-light"
                  )}
                >
                  <td className={cn(TD, STICKY_LEFT_CHECK_BODY, !isParent && STICKY_CHILD_BG)}>
                    {isParent ? (
                      <input
                        type="checkbox"
                        checked={selectedIds.has(row.productId)}
                        onChange={() => onToggleSelect(row.productId)}
                        aria-label={t("selectProduct", { sku: product.sku })}
                        className="align-middle"
                      />
                    ) : (
                      <span className="block w-3" aria-hidden />
                    )}
                  </td>
                  <td
                    className={cn(
                      TD,
                      STICKY_LEFT_PRODUCT_BODY,
                      !isParent && STICKY_CHILD_BG
                    )}
                  >
                    <div
                      className={cn(
                        "flex min-w-[15rem] items-center gap-2 pr-1",
                        !isParent && "pl-4"
                      )}
                    >
                      {hasChildren ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-7 shrink-0 text-oboya-blue-dark/70 hover:bg-oboya-blue/10 hover:text-oboya-blue"
                          onClick={() => toggleCollapsed(row.productId)}
                          aria-expanded={!isCollapsed}
                          aria-label={
                            isCollapsed
                              ? t("expandColors", { count: childCount })
                              : t("collapseColors", { count: childCount })
                          }
                        >
                          {isCollapsed ? (
                            <ChevronRight className="size-4" />
                          ) : (
                            <ChevronDown className="size-4" />
                          )}
                        </Button>
                      ) : (
                        <span className="size-7 shrink-0" aria-hidden />
                      )}
                      <div className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-muted ring-1 ring-border/50">
                        {image ? (
                          <Image
                            src={image}
                            alt=""
                            fill
                            className="object-cover"
                            sizes="56px"
                            unoptimized
                          />
                        ) : null}
                      </div>
                      <div className="min-w-0 flex-1">
                        <span className="block text-sm font-medium leading-snug text-oboya-blue-dark">
                          {isParent
                            ? displayProductName(product, preferredLocale)
                            : variant?.nameI18n?.en ||
                              variant?.name ||
                              row.matchedSku}
                        </span>
                        {isParent && hasChildren ? (
                          <span className="mt-0.5 block text-[10px] font-normal text-muted-foreground">
                            {isCollapsed
                              ? t("colorsCollapsed", { count: childCount })
                              : t("colorsExpanded", { count: childCount })}
                          </span>
                        ) : null}
                        {isParent
                          ? issuesForProduct(issues, row.productId, "colorVariants")
                              .filter((issue) => issue.status === "blocked")
                              .map((issue) => (
                                <span
                                  key={`${issue.field}-${issue.message}`}
                                  role="alert"
                                  className="mt-1 block rounded bg-red-50 px-1.5 py-1 text-[10px] font-normal leading-tight text-red-700 ring-1 ring-red-200"
                                >
                                  <span className="font-medium">{t("productIssue")}: </span>
                                  {issue.message}
                                </span>
                              ))
                          : null}
                        {!isParent && (
                          <span className="mt-0.5 inline-flex rounded bg-oboya-blue/10 px-1.5 py-0.5 text-[10px] font-medium text-oboya-blue">
                            {t("colorOfParent", { parentSku })}
                          </span>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className={cn(TD, "font-mono text-xs font-normal text-oboya-blue-dark/80")}>
                    {isParent || !variant ? (
                      isParent ? product.sku : row.matchedSku
                    ) : (
                      <CellShell
                        field="variantSku"
                        row={row}
                        catalog={catalog}
                        locale={locale}
                        issues={issues}
                        className={FIELD_CELL_SHELL}
                      >
                        <Input
                          className={cn(CONTROL, "min-w-[8rem] font-mono text-xs")}
                          value={variant.sku ?? ""}
                          onChange={(event) =>
                            onPatch(row.productId, { variantSku: event.target.value }, row.variantId)
                          }
                        />
                      </CellShell>
                    )}
                  </td>
                  <td className={TD}>
                    {isParent ? (
                      <CellShell
                        field="moq"
                        row={row}
                        catalog={catalog}
                        locale={locale}
                        issues={issues}
                        className={FIELD_CELL_SHELL}
                      >
                        <Input
                          type="number"
                          min={1}
                          className={cn(CONTROL, "min-w-[5rem]")}
                          value={product.moq}
                          onChange={(event) =>
                            onPatch(row.productId, {
                              moq: Number(event.target.value) || 0,
                            })
                          }
                        />
                      </CellShell>
                    ) : (
                      <CellShell
                        field="variantMoq"
                        row={row}
                        catalog={catalog}
                        locale={locale}
                        issues={issues}
                        className={FIELD_CELL_SHELL}
                      >
                        <Input
                          type="number"
                          min={1}
                          className={cn(CONTROL, "min-w-[5rem]")}
                          value={variant?.moq ?? 1}
                          onChange={(event) =>
                            onPatch(
                              row.productId,
                              {
                                variantMoq: Number(event.target.value) || 0,
                              },
                              row.variantId
                            )
                          }
                        />
                      </CellShell>
                    )}
                  </td>
                  <td className={TD}>
                    {isParent ? (
                      <CellShell
                        field="categoryId"
                        row={row}
                        catalog={catalog}
                        locale={locale}
                        issues={issues}
                        className={FIELD_CELL_SHELL}
                      >
                        <select
                          className={SELECT_CONTROL}
                          value={product.categoryId || ""}
                          onChange={(event) => {
                            const nextCategoryId = event.target.value;
                            const nextCategory = catalog.categories.find(
                              (item) => item.id === nextCategoryId
                            );
                            onPatch(row.productId, {
                              categoryId: nextCategoryId,
                              subcategoryId: nextCategory?.subcategories[0]?.id ?? "",
                            });
                          }}
                        >
                          <option value="">—</option>
                          {withCurrentLabeledOption(
                            categoryOptions(catalog, locale),
                            product.categoryId,
                            (id) =>
                              resolveCatalogDisplayName(catalog, "category", id, locale)
                          ).map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name}
                            </option>
                          ))}
                        </select>
                        <MoreBadge
                          names={normalizeTaxonomy(product).categoryIds.map((id) =>
                            resolveCatalogDisplayName(catalog, "category", id, locale)
                          )}
                        />
                      </CellShell>
                    ) : (
                      <DimmedDash />
                    )}
                  </td>
                  <td className={TD}>
                    {isParent ? (
                      <CellShell
                        field="subcategoryId"
                        row={row}
                        catalog={catalog}
                        locale={locale}
                        issues={issues}
                        className={FIELD_CELL_SHELL}
                      >
                        <select
                          className={SELECT_CONTROL}
                          value={product.subcategoryId || ""}
                          onChange={(event) =>
                            onPatch(row.productId, {
                              subcategoryId: event.target.value,
                            })
                          }
                        >
                          <option value="">—</option>
                          {withCurrentLabeledOption(
                            subcategoryOptions(catalog, product.categoryId, locale),
                            product.subcategoryId,
                            (id) =>
                              resolveCatalogDisplayName(catalog, "subcategory", id, locale)
                          ).map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name}
                            </option>
                          ))}
                        </select>
                        <MoreBadge
                          names={normalizeTaxonomy(product).subcategoryIds.map((id) =>
                            resolveCatalogDisplayName(catalog, "subcategory", id, locale)
                          )}
                        />
                      </CellShell>
                    ) : (
                      <DimmedDash />
                    )}
                  </td>
                  <td className={TD}>
                    {isParent ? (
                      <CellShell
                        field="application"
                        row={row}
                        catalog={catalog}
                        locale={locale}
                        issues={issues}
                        className={FIELD_CELL_SHELL}
                      >
                        <MultiSelectCell
                          options={withCurrentLabeledOptions(
                            filterOptionLabels(catalog, "applications", locale),
                            product.application,
                            (id) =>
                              resolveCatalogDisplayName(catalog, "application", id, locale)
                          )}
                          values={product.application ?? []}
                          onChange={(application) =>
                            onPatch(row.productId, { application })
                          }
                        />
                      </CellShell>
                    ) : (
                      <DimmedDash />
                    )}
                  </td>
                  <td className={TD}>
                    {isParent ? (
                      <CellShell
                        field="cultures"
                        row={row}
                        catalog={catalog}
                        locale={locale}
                        issues={issues}
                        className={FIELD_CELL_SHELL}
                      >
                        <MultiSelectCell
                          options={withCurrentLabeledOptions(
                            filterOptionLabels(catalog, "cultures", locale),
                            product.cultures,
                            (id) =>
                              resolveCatalogDisplayName(catalog, "cultures", id, locale)
                          )}
                          values={product.cultures ?? []}
                          onChange={(cultures) => onPatch(row.productId, { cultures })}
                        />
                      </CellShell>
                    ) : (
                      <DimmedDash />
                    )}
                  </td>
                  <td className={TD}>
                    {isParent ? (
                      <CellShell
                        field="certifications"
                        row={row}
                        catalog={catalog}
                        locale={locale}
                        issues={issues}
                        className={FIELD_CELL_SHELL}
                      >
                        <MultiSelectCell
                          options={withCurrentLabeledOptions(
                            filterOptionLabels(catalog, "certifications", locale),
                            product.certifications,
                            (id) =>
                              resolveCatalogDisplayName(
                                catalog,
                                "certifications",
                                id,
                                locale
                              )
                          )}
                          values={product.certifications ?? []}
                          onChange={(certifications) =>
                            onPatch(row.productId, { certifications })
                          }
                        />
                      </CellShell>
                    ) : (
                      <DimmedDash />
                    )}
                  </td>
                  <td className={TD}>
                    {isParent ? (
                      <CellShell
                        field="countryOfOrigin"
                        row={row}
                        catalog={catalog}
                        locale={locale}
                        issues={issues}
                        className={FIELD_CELL_SHELL}
                      >
                        <select
                          className={SELECT_CONTROL}
                          value={product.countryOfOrigin || ""}
                          onChange={(event) =>
                            onPatch(row.productId, {
                              countryOfOrigin: event.target.value,
                            })
                          }
                        >
                          <option value="">—</option>
                          {withCurrentLabeledOption(
                            filterOptionLabels(catalog, "countriesOfOrigin", locale),
                            product.countryOfOrigin,
                            (id) =>
                              resolveCatalogDisplayName(
                                catalog,
                                "countryOfOrigin",
                                id,
                                locale
                              )
                          ).map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name}
                            </option>
                          ))}
                        </select>
                      </CellShell>
                    ) : (
                      <DimmedDash />
                    )}
                  </td>
                  <td className={TD}>
                    {isParent ? (
                      <CellShell
                        field="enabledCountries"
                        row={row}
                        catalog={catalog}
                        locale={locale}
                        issues={issues}
                        className={FIELD_CELL_SHELL}
                      >
                        <MultiSelectCell
                          options={withCurrentLabeledOptions(
                            marketOptions(catalog),
                            enabledMarketCodes,
                            (id) =>
                              resolveCatalogDisplayName(catalog, "market", id, locale)
                          )}
                          values={enabledMarketCodes}
                          onChange={(codes) => {
                            const enabledCountries: Record<string, boolean> = {};
                            const codesSet = new Set(codes);
                            for (const country of catalog.countries) {
                              enabledCountries[country.code] = codesSet.has(country.code);
                            }
                            for (const code of codes) {
                              if (!(code in enabledCountries)) {
                                enabledCountries[code] = true;
                              }
                            }
                            onPatch(row.productId, { enabledCountries });
                          }}
                        />
                      </CellShell>
                    ) : (
                      <DimmedDash />
                    )}
                  </td>
                  <td className={TD}>
                    {isParent ? (
                      <CellShell
                        field="status"
                        row={row}
                        catalog={catalog}
                        locale={locale}
                        issues={issues}
                        className={FIELD_CELL_SHELL}
                      >
                        <label className="flex h-9 items-center gap-2 text-sm font-normal">
                          <input
                            type="checkbox"
                            checked={product.status === "published"}
                            onChange={(event) =>
                              onPatch(row.productId, {
                                status: event.target.checked ? "published" : "draft",
                              })
                            }
                          />
                          Shop
                        </label>
                      </CellShell>
                    ) : (
                      <DimmedDash />
                    )}
                  </td>
                  <td className={TD}>
                    {isParent ? (
                      <CellShell
                        field="saleMode"
                        row={row}
                        catalog={catalog}
                        locale={locale}
                        issues={issues}
                        className={FIELD_CELL_SHELL}
                      >
                        <select
                          className={SELECT_CONTROL}
                          value={product.saleMode === "quote" ? "quote" : "stock"}
                          onChange={(event) =>
                            onPatch(row.productId, {
                              saleMode: event.target.value === "quote" ? "quote" : "stock",
                            })
                          }
                        >
                          <option value="stock">{t("saleModeStock")}</option>
                          <option value="quote">{t("saleModeQuote")}</option>
                        </select>
                      </CellShell>
                    ) : (
                      <DimmedDash />
                    )}
                  </td>
                  <td className={TD}>
                    {isParent ? (
                      <CellShell
                        field="boost"
                        row={row}
                        catalog={catalog}
                        locale={locale}
                        issues={issues}
                        className={FIELD_CELL_SHELL}
                      >
                        <Input
                          type="number"
                          min={PRODUCT_BOOST_MIN}
                          max={PRODUCT_BOOST_MAX}
                          step={1}
                          className={cn(CONTROL, "min-w-[5rem]")}
                          value={product.boost ? product.boost : ""}
                          placeholder="0"
                          onChange={(event) =>
                            onPatch(row.productId, {
                              boost: event.target.value === "" ? 0 : Number(event.target.value),
                            })
                          }
                        />
                      </CellShell>
                    ) : (
                      <DimmedDash />
                    )}
                  </td>
                  <td
                    className={cn(TD, "min-w-[11rem]", isQuote && "pointer-events-none opacity-40")}
                    inert={isQuote || undefined}
                    title={isQuote ? t("priceDisabledOnRequest") : undefined}
                  >
                    {isParent ? (
                      <CellShell
                        field="priceUsd"
                        row={row}
                        catalog={catalog}
                        locale={locale}
                        issues={issues}
                        className={PRICE_CELL_SHELL}
                      >
                        <BulkPriceInput
                          currency="USD"
                          value={product.prices?.USD}
                          onChange={(next) =>
                            onPatch(row.productId, { priceUsd: next })
                          }
                        />
                      </CellShell>
                    ) : (
                      <CellShell
                        field="variantPriceUsd"
                        row={row}
                        catalog={catalog}
                        locale={locale}
                        issues={issues}
                        className={PRICE_CELL_SHELL}
                      >
                        <BulkPriceInput
                          currency="USD"
                          value={variant?.prices?.USD}
                          placeholder={formatPricePlaceholder(product.prices?.USD, "USD")}
                          onChange={(next) =>
                            onPatch(
                              row.productId,
                              { variantPriceUsd: next },
                              row.variantId
                            )
                          }
                        />
                      </CellShell>
                    )}
                  </td>
                  <td
                    className={cn(TD, "min-w-[11rem]", isQuote && "pointer-events-none opacity-40")}
                    inert={isQuote || undefined}
                    title={isQuote ? t("priceDisabledOnRequest") : undefined}
                  >
                    {isParent ? (
                      <CellShell
                        field="priceBrl"
                        row={row}
                        catalog={catalog}
                        locale={locale}
                        issues={issues}
                        className={PRICE_CELL_SHELL}
                      >
                        <BulkPriceInput
                          currency="BRL"
                          value={product.prices?.BRL}
                          onChange={(next) =>
                            onPatch(row.productId, { priceBrl: next })
                          }
                        />
                      </CellShell>
                    ) : (
                      <CellShell
                        field="variantPriceBrl"
                        row={row}
                        catalog={catalog}
                        locale={locale}
                        issues={issues}
                        className={PRICE_CELL_SHELL}
                      >
                        <BulkPriceInput
                          currency="BRL"
                          value={variant?.prices?.BRL}
                          placeholder={formatPricePlaceholder(product.prices?.BRL, "BRL")}
                          onChange={(next) =>
                            onPatch(
                              row.productId,
                              { variantPriceBrl: next },
                              row.variantId
                            )
                          }
                        />
                      </CellShell>
                    )}
                  </td>
                  <td
                    className={cn(TD, "min-w-[11rem]", isQuote && "pointer-events-none opacity-40")}
                    inert={isQuote || undefined}
                    title={isQuote ? t("priceDisabledOnRequest") : undefined}
                  >
                    {isParent ? (
                      <CellShell
                        field="priceEur"
                        row={row}
                        catalog={catalog}
                        locale={locale}
                        issues={issues}
                        className={PRICE_CELL_SHELL}
                      >
                        <BulkPriceInput
                          currency="EUR"
                          value={product.prices?.EUR}
                          onChange={(next) =>
                            onPatch(row.productId, { priceEur: next })
                          }
                        />
                      </CellShell>
                    ) : (
                      <CellShell
                        field="variantPriceEur"
                        row={row}
                        catalog={catalog}
                        locale={locale}
                        issues={issues}
                        className={PRICE_CELL_SHELL}
                      >
                        <BulkPriceInput
                          currency="EUR"
                          value={variant?.prices?.EUR}
                          placeholder={formatPricePlaceholder(product.prices?.EUR, "EUR")}
                          onChange={(next) =>
                            onPatch(
                              row.productId,
                              { variantPriceEur: next },
                              row.variantId
                            )
                          }
                        />
                      </CellShell>
                    )}
                  </td>
                  {(
                    [
                      ["defaultColor", "variantColor", "hex"],
                      ["defaultColorNameEn", "variantNameEn", "en"],
                      ["defaultColorNamePt", "variantNamePt", "pt-BR"],
                      ["defaultColorNameEs", "variantNameEs", "es"],
                      ["defaultColorNameZh", "variantNameZh", "zh-CN"],
                    ] as const
                  ).map(([parentField, variantField, locale_]) => {
                    const parentValue =
                      locale_ === "hex"
                        ? product.defaultColor ?? ""
                        : product.defaultColorName?.[locale_] ?? "";
                    const variantValue =
                      locale_ === "hex"
                        ? variant?.color ?? ""
                        : locale_ === "en"
                          ? variant?.nameI18n?.en ?? variant?.name ?? ""
                          : variant?.nameI18n?.[locale_] ?? "";
                    if (!isParent && !variant) {
                      return (
                        <td key={variantField} className={TD}>
                          <DimmedDash />
                        </td>
                      );
                    }
                    return (
                      <td key={variantField} className={TD}>
                        <CellShell
                          field={isParent ? parentField : variantField}
                          row={row}
                          catalog={catalog}
                          locale={locale}
                          issues={issues}
                          className={FIELD_CELL_SHELL}
                        >
                          <div className="flex items-center gap-1.5">
                            {locale_ === "hex" &&
                            /^#[0-9A-Fa-f]{6}$/.test(isParent ? parentValue : variantValue) ? (
                              <span
                                aria-hidden
                                className="size-5 shrink-0 rounded border border-border/60"
                                style={{ backgroundColor: isParent ? parentValue : variantValue }}
                              />
                            ) : null}
                            <Input
                              className={cn(CONTROL, locale_ === "hex" && "font-mono text-xs")}
                              value={isParent ? parentValue : variantValue}
                              onChange={(event) =>
                                onPatch(
                                  row.productId,
                                  { [isParent ? parentField : variantField]: event.target.value },
                                  isParent ? undefined : row.variantId
                                )
                              }
                            />
                          </div>
                        </CellShell>
                      </td>
                    );
                  })}
                  <td className={TD}>
                    {!isParent && variant ? (
                      <CellShell
                        field="variantImage"
                        row={row}
                        catalog={catalog}
                        locale={locale}
                        issues={issues}
                        className="min-w-[15rem]"
                      >
                        <BulkVariantImageInput
                          value={variant.image ?? ""}
                          onChange={(url) =>
                            onPatch(row.productId, { variantImage: url }, row.variantId)
                          }
                        />
                      </CellShell>
                    ) : (
                      <DimmedDash />
                    )}
                  </td>
                  <td className={TD}>
                    {!isParent && variant ? (
                      <CellShell
                        field="variantSortOrder"
                        row={row}
                        catalog={catalog}
                        locale={locale}
                        issues={issues}
                        className="min-w-[5rem]"
                      >
                        <Input
                          type="number"
                          min={0}
                          step={1}
                          className={cn(CONTROL, "min-w-[5rem]")}
                          value={variant.sortOrder ?? 0}
                          onChange={(event) =>
                            onPatch(
                              row.productId,
                              { variantSortOrder: Number(event.target.value) },
                              row.variantId
                            )
                          }
                        />
                      </CellShell>
                    ) : (
                      <DimmedDash />
                    )}
                  </td>
                  <BulkContentCells
                    row={row}
                    catalog={catalog}
                    locale={locale}
                    issues={issues}
                    expanded={localesExpanded}
                    onPatch={onPatch}
                    onSeedText={onSeedText}
                  />
                  <td className={cn(TD, STICKY_RIGHT_BODY, !isParent && STICKY_CHILD_BG)}>
                    {isParent ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8 text-muted-foreground hover:bg-oboya-orange/10 hover:text-oboya-orange"
                        onClick={() => onRemove(row.productId)}
                        aria-label={t("removeProduct", { sku: product.sku })}
                      >
                        <X className="size-4" />
                      </Button>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
