"use client";

import Image from "next/image";
import { createPortal } from "react-dom";
import { Search, X } from "lucide-react";
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter, usePathname } from "@/i18n/navigation";
import { useShop } from "@/contexts/ShopContext";
import { useOverlayA11y } from "@/hooks/use-overlay-a11y";
import { useIsLg } from "@/components/shop/header/use-is-lg";
import { getShopCatalog } from "@/lib/shop/catalog";
import { categoryHref, searchHref } from "@/lib/shop/category-links";
import { resolveCatalogPrice, resolveVariantImage } from "@/lib/shop/color-variants";
import { formatShopPrice } from "@/lib/shop/format-price";
import { needsUnoptimized } from "@/lib/shop/image-host";
import { pickLocalizedLabel } from "@/lib/shop/localized-label";
import { getEffectiveSaleMode } from "@/lib/shop/sale-mode";
import { useProductName } from "@/lib/shop/use-product-name";
import type { ShopCategory, ShopLocalizedText, ShopProduct } from "@/lib/shop/types";
import { cn } from "@/lib/utils";

const DEBOUNCE_MS = 300;
const MAX_PRODUCTS = 6;
const MAX_CATEGORIES = 4;

function localizedValues(name: string, i18n?: ShopLocalizedText): string[] {
  return [name, ...Object.values(i18n ?? {})]
    .filter((value): value is string => typeof value === "string" && value.trim() !== "")
    .map((value) => value.toLowerCase());
}

function productHaystack(product: ShopProduct, categories: ShopCategory[]): string[] {
  const names = Object.values((product as ShopProduct & { name?: ShopLocalizedText }).name ?? {});
  const categoryNames = categories
    .filter((category) => (product.categoryIds ?? [product.categoryId]).includes(category.id))
    .flatMap((category) => localizedValues(category.name, category.nameI18n));
  return [
    ...names.filter(Boolean).map((value) => String(value).toLowerCase()),
    product.id.replace(/-/g, " ").toLowerCase(),
    product.sku.toLowerCase(),
    ...(product.colorVariants ?? []).map((variant) => (variant.sku ?? "").toLowerCase()),
    ...product.tags.map((tag) => tag.toLowerCase()),
    ...categoryNames,
  ].filter(Boolean);
}

function searchProducts(
  products: ShopProduct[],
  categories: ShopCategory[],
  query: string
): ShopProduct[] {
  const q = query.toLowerCase().trim();
  if (!q) return [];
  const scored: Array<{ product: ShopProduct; rank: number }> = [];
  for (const product of products) {
    const hay = productHaystack(product, categories);
    if (!hay.some((value) => value.includes(q))) continue;
    // Exact/prefix SKU and name matches first, everything else after.
    const rank = hay.some((value) => value.startsWith(q)) ? 0 : 1;
    scored.push({ product, rank });
    if (scored.length > 400) break;
  }
  return scored
    .sort((a, b) => a.rank - b.rank)
    .slice(0, MAX_PRODUCTS)
    .map((entry) => entry.product);
}

interface CategoryHit {
  category: ShopCategory;
  subcategory?: ShopCategory["subcategories"][number];
}

function searchCategories(categories: ShopCategory[], query: string): CategoryHit[] {
  const q = query.toLowerCase().trim();
  if (!q) return [];
  const hits: CategoryHit[] = [];
  for (const category of categories) {
    if (localizedValues(category.name, category.nameI18n).some((value) => value.includes(q))) {
      hits.push({ category });
    }
    for (const subcategory of category.subcategories) {
      if (localizedValues(subcategory.name, subcategory.nameI18n).some((value) => value.includes(q))) {
        hits.push({ category, subcategory });
      }
    }
  }
  return hits.slice(0, MAX_CATEGORIES);
}

type Option =
  | { kind: "product"; key: string; product: ShopProduct }
  | { kind: "category"; key: string; hit: CategoryHit }
  | { kind: "all"; key: string };

export function ShopSearch({ className }: { className?: string }) {
  const t = useTranslations("shop");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const getProductName = useProductName();
  const { search, setSearch, categories, catalogReady, displayCurrency, isAllCountries } = useShop();
  const isLg = useIsLg();
  const onListing = pathname === "/shop";

  const [value, setValue] = useState(onListing ? search : "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const dirtyRef = useRef(false);
  const suppressFocusRef = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const sheetInputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const sheetOpen = open && !isLg;
  const panelOpen = open && isLg;

  // Pull the query from the listing only while this input is not being edited.
  useEffect(() => {
    if (!onListing || dirtyRef.current) return;
    setValue(search);
  }, [search, onListing]);

  // Listing route: push edits to the shop state (debounced), as the old toolbar did.
  useEffect(() => {
    if (!onListing || !dirtyRef.current) return;
    if (value === search) {
      dirtyRef.current = false;
      return;
    }
    const id = window.setTimeout(() => setSearch(value), DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [value, search, setSearch, onListing]);

  const deferred = useDeferredValue(value);
  const { options, productCount, categoryCount } = useMemo(() => {
    const query = deferred.trim();
    if (!query || !catalogReady) {
      return { options: [] as Option[], productCount: 0, categoryCount: 0 };
    }
    const products = searchProducts(getShopCatalog().products, categories, query);
    const hits = searchCategories(categories, query);
    const list: Option[] = [
      ...products.map((product) => ({ kind: "product" as const, key: `p-${product.id}`, product })),
      ...hits.map((hit) => ({
        kind: "category" as const,
        key: `c-${hit.category.id}-${hit.subcategory?.id ?? ""}`,
        hit,
      })),
      { kind: "all" as const, key: "all" },
    ];
    return { options: list, productCount: products.length, categoryCount: hits.length };
  }, [deferred, catalogReady, categories]);

  const close = useCallback(() => {
    suppressFocusRef.current = true;
    window.setTimeout(() => {
      suppressFocusRef.current = false;
    }, 400);
    setOpen(false);
    setActive(-1);
  }, []);

  const submit = useCallback(
    (query: string) => {
      const trimmed = query.trim();
      close();
      if (onListing) {
        dirtyRef.current = false;
        setSearch(trimmed);
        return;
      }
      if (trimmed) router.push(searchHref(trimmed));
    },
    [close, onListing, router, setSearch]
  );

  const choose = useCallback(
    (option: Option) => {
      if (option.kind === "all") {
        submit(value);
        return;
      }
      close();
      if (option.kind === "product") {
        router.push(`/shop/products/${encodeURIComponent(option.product.sku || option.product.id)}`);
      } else {
        router.push(categoryHref(option.hit.category, option.hit.subcategory));
      }
    },
    [close, router, submit, value]
  );

  // Desktop dropdown: close on outside press.
  useEffect(() => {
    if (!panelOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close();
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [panelOpen, close]);

  useOverlayA11y({ open: sheetOpen, onClose: close, containerRef: sheetRef });

  const showList = value.trim() !== "";
  const activeId = active >= 0 && options[active] ? `${listId}-opt-${active}` : undefined;

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (options.length === 0) return;
      event.preventDefault();
      setOpen(true);
      const step = event.key === "ArrowDown" ? 1 : -1;
      // Cycle through -1 (input) and every option.
      setActive((current) => ((current + step + 1 + options.length + 1) % (options.length + 1)) - 1);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const option = options[active];
      if (option) choose(option);
      else submit(value);
      return;
    }
    if (event.key === "Escape" && panelOpen) {
      event.preventDefault();
      close();
    }
  };

  const onChange = (next: string) => {
    dirtyRef.current = true;
    setValue(next);
    setActive(-1);
    setOpen(true);
  };

  const clear = () => {
    dirtyRef.current = true;
    setValue("");
    setActive(-1);
    if (onListing) {
      setSearch("");
      dirtyRef.current = false;
    }
  };

  const renderInput = (ref: React.Ref<HTMLInputElement>, inSheet: boolean) => (
    <form
      role="search"
      aria-label={t("header.searchLabel")}
      onSubmit={(event) => {
        event.preventDefault();
        submit(value);
      }}
      className="relative min-w-0 flex-1"
    >
      <label className="sr-only" htmlFor={`${listId}-input${inSheet ? "-sheet" : ""}`}>
        {t("header.searchLabel")}
      </label>
      <Search
        className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <input
        id={`${listId}-input${inSheet ? "-sheet" : ""}`}
        ref={ref}
        type="search"
        role="combobox"
        aria-expanded={showList && open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={activeId}
        enterKeyHint="search"
        autoComplete="off"
        value={value}
        placeholder={t("searchPlaceholder")}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        onFocus={() => {
          if (suppressFocusRef.current) return;
          setOpen(true);
        }}
        className={cn(
          "h-11 w-full rounded-full border border-border bg-white pl-10 text-base leading-normal text-oboya-blue-dark shadow-sm outline-none placeholder:text-muted-foreground focus-visible:border-oboya-blue focus-visible:ring-2 focus-visible:ring-oboya-blue/30 md:text-sm",
          "[&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden [&::placeholder]:overflow-hidden [&::placeholder]:text-ellipsis",
          value ? "pr-11" : "pr-4"
        )}
      />
      {value ? (
        <button
          type="button"
          onClick={() => {
            clear();
            (inSheet ? sheetInputRef.current : inputRef.current)?.focus();
          }}
          aria-label={t("clearSearch")}
          className="absolute top-1/2 right-0.5 flex size-10 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:text-oboya-blue-dark focus-visible:ring-2 focus-visible:ring-oboya-blue/40 focus-visible:outline-none"
        >
          <X className="size-4" aria-hidden />
        </button>
      ) : null}
    </form>
  );

  const renderOption = (option: Option, index: number) => {
    const selected = index === active;
    const base = cn(
      "flex min-h-11 w-full cursor-pointer items-center gap-3 px-3 py-2 text-left text-sm text-oboya-blue-dark",
      selected ? "bg-oboya-soft-white" : "hover:bg-oboya-soft-white/70"
    );
    const common = {
      id: `${listId}-opt-${index}`,
      role: "option" as const,
      "aria-selected": selected,
      onMouseDown: (event: React.MouseEvent) => event.preventDefault(),
      onClick: () => choose(option),
      onMouseEnter: () => setActive(index),
    };

    if (option.kind === "product") {
      const { product } = option;
      const image = resolveVariantImage(product, null);
      const quote = getEffectiveSaleMode(product) === "quote";
      const price = displayCurrency ? resolveCatalogPrice(product, displayCurrency) : 0;
      return (
        <li key={option.key} {...common} className={base}>
          <span className="relative size-11 shrink-0 overflow-hidden rounded-md bg-oboya-soft-white">
            <Image
              src={image}
              alt=""
              fill
              sizes="44px"
              unoptimized={needsUnoptimized(image)}
              className="object-contain p-0.5"
            />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{getProductName(product)}</span>
            <span className="block truncate text-xs text-muted-foreground">
              {t("card.sku", { sku: product.sku })}
            </span>
          </span>
          <span className="shrink-0 text-xs font-medium text-oboya-blue">
            {quote
              ? t("search.onDemand")
              : price > 0 && displayCurrency
                ? formatShopPrice(price, displayCurrency)
                : isAllCountries
                  ? t("localPriceOnly")
                  : t("search.onDemand")}
          </span>
        </li>
      );
    }

    if (option.kind === "category") {
      const { category, subcategory } = option.hit;
      const categoryLabel = pickLocalizedLabel(locale, category.name, category.nameI18n);
      const label = subcategory
        ? pickLocalizedLabel(locale, subcategory.name, subcategory.nameI18n)
        : categoryLabel;
      return (
        <li key={option.key} {...common} className={base}>
          <span className="min-w-0 flex-1 truncate font-medium">{label}</span>
          {subcategory ? (
            <span className="shrink-0 truncate text-xs text-muted-foreground">
              {t("search.inCategory", { category: categoryLabel })}
            </span>
          ) : null}
        </li>
      );
    }

    return (
      <li key={option.key} {...common} className={cn(base, "font-medium text-oboya-blue")}>
        <Search className="size-4 shrink-0" aria-hidden />
        <span className="min-w-0 truncate">{t("search.seeAllResults", { query: value.trim() })}</span>
      </li>
    );
  };

  const list = (
    <div className="max-h-[70dvh] overflow-y-auto overscroll-contain py-1 lg:max-h-[28rem]">
      {!showList ? (
        <p className="px-3 py-3 text-sm text-muted-foreground">{t("search.hint")}</p>
      ) : (
        <>
          {options.length === 1 && deferred.trim() ? (
            <p className="px-3 py-3 text-sm text-muted-foreground" role="status">
              {t("search.noMatches", { query: deferred.trim() })}
            </p>
          ) : null}
          <ul id={listId} role="listbox" aria-label={t("search.suggestionsLabel")}>
            {options.map((option, index) => (
              <FragmentWithHeading
                key={option.key}
                heading={
                  index === 0 && productCount > 0
                    ? t("search.products")
                    : index === productCount && categoryCount > 0
                      ? t("search.categories")
                      : null
                }
              >
                {renderOption(option, index)}
              </FragmentWithHeading>
            ))}
          </ul>
        </>
      )}
    </div>
  );

  return (
    <div ref={rootRef} className={cn("relative min-w-0", className)}>
      {renderInput(inputRef, false)}

      {panelOpen ? (
        <div className="absolute inset-x-0 top-full z-50 mt-2 overflow-hidden rounded-2xl border border-border bg-white shadow-lg">
          {list}
        </div>
      ) : null}

      {sheetOpen
        ? createPortal(
            <div
              ref={sheetRef}
              role="dialog"
              aria-modal="true"
              aria-label={t("header.searchLabel")}
              className="fixed inset-0 z-[110] flex flex-col bg-white"
            >
              <div className="flex items-center gap-2 border-b border-border px-3 py-2">
                {renderInput(sheetInputRef, true)}
                <button
                  type="button"
                  onClick={close}
                  className="inline-flex h-11 shrink-0 items-center rounded-lg px-2 text-sm font-medium text-oboya-blue hover:underline focus-visible:ring-2 focus-visible:ring-oboya-blue/40 focus-visible:outline-none"
                >
                  {t("header.closeSearch")}
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">{list}</div>
            </div>,
            document.body
          )
        : null}
    </div>
  );
}

/** A listbox row preceded by an optional presentational group heading. */
function FragmentWithHeading({
  heading,
  children,
}: {
  heading: string | null;
  children: React.ReactNode;
}) {
  return (
    <>
      {heading ? (
        <li role="presentation" className="px-3 pt-2 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          {heading}
        </li>
      ) : null}
      {children}
    </>
  );
}
