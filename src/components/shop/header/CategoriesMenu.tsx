"use client";

import Image from "next/image";
import { createPortal } from "react-dom";
import { ChevronDown, Menu, X } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { CategoryIcon } from "@/components/shop/CategoryIcon";
import { useShop } from "@/contexts/ShopContext";
import { useOverlayA11y } from "@/hooks/use-overlay-a11y";
import { getShopCatalog } from "@/lib/shop/catalog";
import { categoriesWithProducts, categoryCoverImage } from "@/lib/shop/category-media";
import { categoryHref } from "@/lib/shop/category-links";
import { needsUnoptimized } from "@/lib/shop/image-host";
import { pickLocalizedLabel } from "@/lib/shop/localized-label";
import type { ShopCategory } from "@/lib/shop/types";
import { cn } from "@/lib/utils";

/** Categories that have products (all of them when none do yet). */
function useMenuCategories() {
  const { categories, catalogReady } = useShop();
  return useMemo(() => {
    if (!catalogReady) return [] as ShopCategory[];
    const withProducts = categoriesWithProducts(categories, getShopCatalog().products);
    return withProducts.length > 0 ? withProducts : categories;
  }, [categories, catalogReady]);
}

const FOCUS_RING =
  "focus-visible:ring-2 focus-visible:ring-oboya-blue/40 focus-visible:outline-none";

/** Desktop: "All categories" trigger + popover with categories on the left, subcategories and cover on the right. */
export function CategoriesPopover() {
  const t = useTranslations("shop");
  const locale = useLocale();
  const categories = useMenuCategories();
  const [open, setOpen] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  const active = categories.find((category) => category.id === activeId) ?? categories[0];
  const cover = useMemo(
    () => (open && active ? categoryCoverImage(active.id, getShopCatalog().products) : null),
    [open, active]
  );

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") close(true);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, close]);

  const rows = () =>
    Array.from(rootRef.current?.querySelectorAll<HTMLElement>("[data-category-row]") ?? []);

  const onRowKeyDown = (event: KeyboardEvent<HTMLElement>, index: number) => {
    const list = rows();
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next = (index + (event.key === "ArrowDown" ? 1 : -1) + list.length) % list.length;
      list[next]?.focus();
    } else if (event.key === "ArrowRight") {
      const first = rootRef.current?.querySelector<HTMLElement>("[data-sub-link]");
      if (first) {
        event.preventDefault();
        first.focus();
      }
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      list[event.key === "Home" ? 0 : list.length - 1]?.focus();
    }
  };

  const onSubKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "ArrowLeft") return;
    event.preventDefault();
    rootRef.current
      ?.querySelector<HTMLElement>(`[data-category-row][data-id="${active?.id}"]`)
      ?.focus();
  };

  const label = (category: { name: string; nameI18n?: ShopCategory["nameI18n"] }) =>
    pickLocalizedLabel(locale, category.name, category.nameI18n);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-haspopup="true"
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
            requestAnimationFrame(() => rows()[0]?.focus());
          }
        }}
        className={cn(
          "inline-flex h-11 items-center gap-2 rounded-lg bg-oboya-blue px-4 text-sm font-semibold text-white hover:bg-oboya-blue-dark",
          FOCUS_RING
        )}
      >
        <Menu className="size-4" aria-hidden />
        {t("header.allCategories")}
        <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} aria-hidden />
      </button>

      {open && active ? (
        <div
          id={panelId}
          className="absolute top-full left-0 z-50 mt-2 grid w-[min(58rem,calc(100vw-3rem))] grid-cols-[16rem_1fr] overflow-hidden rounded-2xl border border-border bg-white shadow-xl"
        >
          <ul className="max-h-[70vh] overflow-y-auto border-r border-border bg-oboya-soft-white/60 py-2">
            {categories.map((category, index) => {
              const selected = category.id === active.id;
              return (
                <li key={category.id}>
                  <Link
                    href={categoryHref(category)}
                    data-category-row
                    data-id={category.id}
                    aria-current={selected ? "true" : undefined}
                    onMouseEnter={() => setActiveId(category.id)}
                    onFocus={() => setActiveId(category.id)}
                    onKeyDown={(event) => onRowKeyDown(event, index)}
                    onClick={() => close(false)}
                    className={cn(
                      "flex min-h-11 items-center gap-3 px-4 py-2 text-sm text-oboya-blue-dark",
                      selected ? "bg-white font-semibold text-oboya-blue" : "hover:bg-white/70",
                      FOCUS_RING
                    )}
                  >
                    <CategoryIcon category={category} className="size-4 shrink-0 text-oboya-green" />
                    <span className="min-w-0 flex-1 truncate">{label(category)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>

          <div className="grid min-w-0 grid-cols-[1fr_12rem] gap-6 p-5">
            <div className="min-w-0">
              <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                {t("header.subcategories")}
              </p>
              <ul className="mt-2 grid max-h-[55vh] gap-x-4 overflow-y-auto sm:grid-cols-2">
                <li className="sm:col-span-2">
                  <Link
                    href={categoryHref(active)}
                    data-sub-link
                    onKeyDown={onSubKeyDown}
                    onClick={() => close(false)}
                    className={cn(
                      "flex min-h-11 items-center rounded-md text-sm font-semibold text-oboya-blue hover:underline",
                      FOCUS_RING
                    )}
                  >
                    {t("header.viewAll", { category: label(active) })}
                  </Link>
                </li>
                {active.subcategories.map((sub) => (
                  <li key={sub.id}>
                    <Link
                      href={categoryHref(active, sub)}
                      data-sub-link
                      onKeyDown={onSubKeyDown}
                      onClick={() => close(false)}
                      className={cn(
                        "flex min-h-11 items-center rounded-md text-sm text-oboya-blue-dark hover:text-oboya-green hover:underline",
                        FOCUS_RING
                      )}
                    >
                      {label(sub)}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div className="relative hidden aspect-[4/5] self-start overflow-hidden rounded-xl bg-oboya-soft-white xl:block">
              {cover ? (
                <Image
                  src={cover}
                  alt=""
                  fill
                  sizes="192px"
                  unoptimized={needsUnoptimized(cover)}
                  className="object-contain p-3"
                />
              ) : (
                <CategoryIcon
                  category={active}
                  className="absolute top-1/2 left-1/2 size-12 -translate-x-1/2 -translate-y-1/2 text-oboya-green/50"
                />
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Mobile: full-height left drawer with an accordion of categories and subcategories. */
export function CategoriesDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useTranslations("shop");
  const locale = useLocale();
  const categories = useMenuCategories();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useOverlayA11y({ open, onClose, containerRef: panelRef });

  if (!open) return null;

  const label = (item: { name: string; nameI18n?: ShopCategory["nameI18n"] }) =>
    pickLocalizedLabel(locale, item.name, item.nameI18n);

  return createPortal(
    <div className="fixed inset-0 z-[110]">
      <button
        type="button"
        tabIndex={-1}
        aria-hidden
        onClick={onClose}
        className="absolute inset-0 bg-oboya-blue-dark/50"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex h-dvh w-[min(22rem,88vw)] flex-col bg-white shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-border px-4">
          <h2 id={titleId} className="py-3 text-base font-semibold text-oboya-blue-dark">
            {t("header.allCategories")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("header.closeCategories")}
            className={cn("flex size-11 items-center justify-center rounded-full text-oboya-blue-dark", FOCUS_RING)}
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-2">
          <li>
            <Link
              href="/shop?all=1"
              onClick={onClose}
              className={cn("flex min-h-11 items-center px-4 text-sm font-semibold text-oboya-blue", FOCUS_RING)}
            >
              {t("header.allProducts")}
            </Link>
          </li>
          {categories.map((category) => {
            const expanded = expandedId === category.id;
            const panelId = `${titleId}-${category.id}`;
            return (
              <li key={category.id} className="border-t border-border/60">
                <button
                  type="button"
                  aria-expanded={expanded}
                  aria-controls={panelId}
                  onClick={() => setExpandedId(expanded ? null : category.id)}
                  className={cn(
                    "flex min-h-12 w-full items-center gap-3 px-4 text-left text-sm font-medium text-oboya-blue-dark",
                    FOCUS_RING
                  )}
                >
                  <CategoryIcon category={category} className="size-4 shrink-0 text-oboya-green" />
                  <span className="min-w-0 flex-1 truncate">{label(category)}</span>
                  <ChevronDown
                    className={cn("size-4 shrink-0 transition-transform", expanded && "rotate-180")}
                    aria-hidden
                  />
                </button>
                {expanded ? (
                  <ul id={panelId} className="bg-oboya-soft-white/60 pb-2">
                    <li>
                      <Link
                        href={categoryHref(category)}
                        onClick={onClose}
                        className={cn(
                          "flex min-h-11 items-center px-12 text-sm font-semibold text-oboya-blue",
                          FOCUS_RING
                        )}
                      >
                        {t("header.viewAll", { category: label(category) })}
                      </Link>
                    </li>
                    {category.subcategories.map((sub) => (
                      <li key={sub.id}>
                        <Link
                          href={categoryHref(category, sub)}
                          onClick={onClose}
                          className={cn(
                            "flex min-h-11 items-center px-12 text-sm text-oboya-blue-dark",
                            FOCUS_RING
                          )}
                        >
                          {label(sub)}
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
    </div>,
    document.body
  );
}
