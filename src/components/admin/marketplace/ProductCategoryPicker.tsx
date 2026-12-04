"use client";

import { useId, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Star, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { normalizeTaxonomy, withPrimaryFirst } from "@/lib/shop/product-taxonomy";
import { pickLocalizedLabel } from "@/lib/shop/localized-label";
import type { ShopCategory } from "@/lib/shop/types";
import { cn } from "@/lib/utils";

export type TaxonomySelection = { categoryIds: string[]; subcategoryIds: string[] };

/** Lowercase without accents, so "vaso" finds "Vasos". */
function fold(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

type Named = { name: string; nameI18n?: Parameters<typeof pickLocalizedLabel>[2] };

function searchText(item: Named) {
  return fold([item.name, ...Object.values(item.nameI18n ?? {})].join(" "));
}

interface ProductCategoryPickerProps {
  categories: ShopCategory[];
  value: Partial<TaxonomySelection> & { categoryId?: string; subcategoryId?: string };
  locale: string;
  disabled?: boolean;
  onChange: (next: TaxonomySelection & { categoryId: string; subcategoryId: string }) => void;
}

export function ProductCategoryPicker({
  categories,
  value,
  locale,
  disabled = false,
  onChange,
}: ProductCategoryPickerProps) {
  const t = useTranslations("admin.taxonomy");
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);

  const { categoryIds, subcategoryIds } = normalizeTaxonomy(value);
  const label = (item: Named) => pickLocalizedLabel(locale, item.name, item.nameI18n);

  const parentOf = useMemo(() => {
    const map = new Map<string, ShopCategory>();
    for (const category of categories) {
      for (const sub of category.subcategories) map.set(sub.id, category);
    }
    return map;
  }, [categories]);
  const subById = useMemo(
    () =>
      new Map(categories.flatMap((c) => c.subcategories.map((s) => [s.id, s] as const))),
    [categories]
  );

  const commit = (nextCategories: string[], nextSubs: string[]) =>
    onChange({
      categoryIds: nextCategories,
      subcategoryIds: nextSubs,
      categoryId: nextCategories[0] ?? "",
      subcategoryId: nextSubs[0] ?? "",
    });

  const toggleCategory = (category: ShopCategory) => {
    if (categoryIds.includes(category.id)) {
      const doomed = new Set(category.subcategories.map((s) => s.id));
      const removed = subcategoryIds.filter((id) => doomed.has(id));
      setNotice(
        removed.length > 0
          ? t("removedCategoryWithSubs", { label: label(category), count: removed.length })
          : ""
      );
      commit(
        categoryIds.filter((id) => id !== category.id),
        subcategoryIds.filter((id) => !doomed.has(id))
      );
    } else {
      setNotice("");
      commit([...categoryIds, category.id], subcategoryIds);
    }
  };

  const toggleSubcategory = (sub: Named & { id: string }, category: ShopCategory) => {
    if (subcategoryIds.includes(sub.id)) {
      setNotice("");
      commit(categoryIds, subcategoryIds.filter((id) => id !== sub.id));
      return;
    }
    const addsCategory = !categoryIds.includes(category.id);
    setNotice(addsCategory ? t("addedParentCategory", { label: label(category) }) : "");
    commit(addsCategory ? [...categoryIds, category.id] : categoryIds, [...subcategoryIds, sub.id]);
  };

  const groups = useMemo(() => {
    const q = fold(query.trim());
    return categories.flatMap((category) => {
      const categoryMatch = !q || searchText(category).includes(q);
      const subs = category.subcategories.filter(
        (sub) => categoryMatch || searchText(sub).includes(q)
      );
      return categoryMatch || subs.length > 0 ? [{ category, subs }] : [];
    });
  }, [categories, query]);

  const options = useMemo(
    () =>
      groups.flatMap(({ category, subs }) => [
        { key: `c:${category.id}`, category, sub: undefined as (Named & { id: string }) | undefined },
        ...subs.map((sub) => ({ key: `s:${sub.id}`, category, sub })),
      ]),
    [groups]
  );
  const activeOption = open ? options[activeIndex] : undefined;
  const optionDomId = (key: string) => `${listId}-opt-${key}`;
  const toggleOption = (option: (typeof options)[number]) =>
    option.sub ? toggleSubcategory(option.sub, option.category) : toggleCategory(option.category);

  const primaryButton = (isPrimary: boolean, name: string, onClick: () => void) => (
    <button
      type="button"
      className={cn(
        "rounded-sm p-0.5 hover:bg-muted",
        isPrimary ? "text-oboya-orange" : "text-muted-foreground"
      )}
      aria-label={isPrimary ? t("primaryLabel", { label: name }) : t("makePrimary", { label: name })}
      aria-pressed={isPrimary}
      title={isPrimary ? t("primary") : t("makePrimary", { label: name })}
      disabled={disabled || isPrimary}
      onClick={onClick}
    >
      <Star className={cn("size-3", isPrimary && "fill-current")} />
    </button>
  );

  const chip = (id: string, name: string, isPrimary: boolean, onPrimary: () => void, onRemove: () => void) => (
    <Badge key={id} variant="secondary" className="gap-1 pr-1">
      {primaryButton(isPrimary, name, onPrimary)}
      {name}
      <button
        type="button"
        className="rounded-sm p-0.5 hover:bg-muted"
        aria-label={t("removeChip", { label: name })}
        disabled={disabled}
        onClick={onRemove}
      >
        <X className="size-3" />
      </button>
    </Badge>
  );

  const first = groups[0];
  const firstSub = first && !searchText(first.category).includes(fold(query.trim())) ? first.subs[0] : undefined;

  const missing = categoryIds.length === 0 || subcategoryIds.length === 0;

  return (
    <div
      ref={rootRef}
      className="space-y-3"
      onBlur={(event) => {
        if (!rootRef.current?.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor={`${listId}-search`}>{t("categoriesLabel")}</Label>
        <Input
          id={`${listId}-search`}
          value={query}
          disabled={disabled}
          placeholder={t("searchPlaceholder")}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={activeOption ? optionDomId(activeOption.key) : undefined}
          autoComplete="off"
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(-1);
            setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") setOpen(false);
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              setOpen(true);
              if (options.length === 0) return;
              const step = event.key === "ArrowDown" ? 1 : -1;
              setActiveIndex((index) => (index + step + options.length) % options.length);
            }
            if (event.key === "Enter") {
              event.preventDefault();
              if (activeOption) {
                toggleOption(activeOption);
                return;
              }
              if (!first) return;
              if (firstSub) toggleSubcategory(firstSub, first.category);
              else toggleCategory(first.category);
            }
          }}
        />
        {open && (
          <div
            id={listId}
            role="listbox"
            aria-multiselectable="true"
            className="max-h-64 overflow-y-auto rounded-md border border-border bg-popover p-1 shadow-sm"
          >
            {groups.length === 0 ? (
              <p className="px-2 py-1.5 text-sm text-muted-foreground">{t("noResults")}</p>
            ) : (
              groups.map(({ category, subs }) => {
                const categorySelected = categoryIds.includes(category.id);
                return (
                  <div key={category.id}>
                    <button
                      type="button"
                      id={optionDomId(`c:${category.id}`)}
                      role="option"
                      tabIndex={-1}
                      disabled={disabled}
                      aria-selected={categorySelected}
                      className={cn(
                        "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm font-medium hover:bg-muted disabled:opacity-50",
                        activeOption?.key === `c:${category.id}` && "bg-muted"
                      )}
                      onClick={() => toggleCategory(category)}
                    >
                      <Check className={cn("size-3.5", !categorySelected && "invisible")} />
                      {label(category)}
                    </button>
                    {subs.map((sub) => {
                      const selected = subcategoryIds.includes(sub.id);
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          id={optionDomId(`s:${sub.id}`)}
                          role="option"
                          tabIndex={-1}
                          disabled={disabled}
                          aria-selected={selected}
                          className={cn(
                            "flex w-full items-center gap-2 rounded py-1.5 pl-7 pr-2 text-left text-sm hover:bg-muted disabled:opacity-50",
                            activeOption?.key === `s:${sub.id}` && "bg-muted"
                          )}
                          onClick={() => toggleSubcategory(sub, category)}
                        >
                          <Check className={cn("size-3.5", !selected && "invisible")} />
                          {label(sub)}
                        </button>
                      );
                    })}
                  </div>
                );
              })
            )}
          </div>
        )}
        <p className="text-xs text-muted-foreground">{t("pickerHint")}</p>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-medium text-muted-foreground">{t("categories")}</span>
          {categoryIds.length === 0 && <span className="text-xs text-muted-foreground">—</span>}
          {categoryIds.map((id) => {
            const category = categories.find((c) => c.id === id);
            if (!category) {
              return chip(id, t("unknownId", { id }), false, () => undefined, () =>
                commit(categoryIds.filter((item) => item !== id), subcategoryIds)
              );
            }
            return chip(
              id,
              label(category),
              id === categoryIds[0],
              () => {
                const firstSub = subcategoryIds.find((subId) => parentOf.get(subId)?.id === id);
                commit(
                  withPrimaryFirst(categoryIds, id),
                  firstSub ? withPrimaryFirst(subcategoryIds, firstSub) : subcategoryIds
                );
              },
              () => toggleCategory(category)
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-medium text-muted-foreground">{t("subcategories")}</span>
          {subcategoryIds.length === 0 && <span className="text-xs text-muted-foreground">—</span>}
          {subcategoryIds.map((id) => {
            const sub = subById.get(id);
            const parent = parentOf.get(id);
            if (!sub || !parent) {
              return chip(id, t("unknownId", { id }), false, () => undefined, () =>
                commit(categoryIds, subcategoryIds.filter((item) => item !== id))
              );
            }
            return chip(
              id,
              `${label(parent)} › ${label(sub)}`,
              id === subcategoryIds[0],
              () =>
                commit(withPrimaryFirst(categoryIds, parent.id), withPrimaryFirst(subcategoryIds, id)),
              () => toggleSubcategory(sub, parent)
            );
          })}
        </div>
      </div>

      <p className="text-xs text-oboya-blue" aria-live="polite">
        {notice}
      </p>
      {missing && (
        <p className="text-xs text-destructive" role="alert">
          {t("categoryRequired")}
        </p>
      )}
    </div>
  );
}
