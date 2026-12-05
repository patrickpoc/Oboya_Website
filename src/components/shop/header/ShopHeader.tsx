"use client";

import { Globe, Heart, ShoppingBag, SlidersHorizontal } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { Container } from "@/components/ui/container";
import { useShop } from "@/contexts/ShopContext";
import { useFavorites } from "@/lib/shop/favorites";
import { CategoriesDrawer, CategoriesPopover } from "@/components/shop/header/CategoriesMenu";
import { MarketSheet } from "@/components/shop/header/MarketSheet";
import { ShopSearch } from "@/components/shop/header/ShopSearch";
import { useIsLg } from "@/components/shop/header/use-is-lg";
import { CountrySelector } from "@/components/shop/toolbar/CountrySelector";
import { CurrencySelector } from "@/components/shop/toolbar/CurrencySelector";
import { cn } from "@/lib/utils";

const FOCUS_RING =
  "focus-visible:ring-2 focus-visible:ring-oboya-blue/40 focus-visible:outline-none";
/** The selectors show their label above; in the header it is only the accessible name. */
const COMPACT_SELECT = "[&>span:first-child]:sr-only";

function Badge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span
      aria-hidden
      className="absolute -top-0.5 -right-0.5 flex min-w-5 items-center justify-center rounded-full bg-oboya-orange px-1 text-[10px] leading-5 font-bold text-white"
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

function IconButton({
  label,
  children,
  ...props
}: {
  label: string;
  children: ReactNode;
} & ({ href: string; onClick?: never } | { onClick: () => void; href?: never })) {
  const className = cn(
    "relative inline-flex size-11 shrink-0 items-center justify-center rounded-full text-oboya-blue-dark hover:bg-oboya-soft-white",
    FOCUS_RING
  );
  if ("href" in props && props.href) {
    return (
      <Link href={props.href} aria-label={label} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <button type="button" aria-label={label} onClick={props.onClick} className={className}>
      {children}
    </button>
  );
}

const linkClass =
  "inline-flex h-11 items-center rounded-lg px-3 text-sm font-medium text-oboya-blue-dark hover:bg-oboya-soft-white hover:text-oboya-blue";

const chipClass =
  "inline-flex h-11 shrink-0 snap-start items-center gap-1.5 rounded-full border border-border bg-white px-4 text-sm font-medium whitespace-nowrap text-oboya-blue-dark hover:border-oboya-green/50 hover:bg-oboya-soft-white";

/**
 * Sticky shop header: search, favorites, quote list, categories and quick links.
 * Mount it once per shop page, above the content. No props.
 */
export function ShopHeader() {
  const t = useTranslations("shop");
  const pathname = usePathname();
  const isLg = useIsLg();
  const { itemCount, setCartOpen, activeFilterCount, setFilterDrawerOpen, shopConfig } = useShop();
  const rfqEnabled = shopConfig.rfq.enabled;
  const { count: favoriteCount } = useFavorites();
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [marketOpen, setMarketOpen] = useState(false);
  const [chipsHidden, setChipsHidden] = useState(false);
  const onListing = pathname === "/shop";

  // Mobile: collapse the chip row while scrolling down, show it again on scroll up or at the top.
  useEffect(() => {
    if (isLg) return;
    let last = window.scrollY;
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const y = window.scrollY;
        if (y < 80 || y < last - 4) setChipsHidden(false);
        else if (y > last + 4) setChipsHidden(true);
        last = y;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [isLg]);

  const quoteLabel = itemCount > 0 ? t("header.quoteListWithCount", { count: itemCount }) : t("header.quoteList");
  const favoritesLabel =
    favoriteCount > 0 ? t("header.favoritesWithCount", { count: favoriteCount }) : t("header.favorites");

  const quickLinks = (
    <>
      <Link href="/shop?offer=1" className={cn(isLg ? linkClass : chipClass, FOCUS_RING)}>
        {t("header.offers")}
      </Link>
      <Link href="/shop#best-sellers" className={cn(isLg ? linkClass : chipClass, FOCUS_RING)}>
        {t("header.bestSellers")}
      </Link>
      <Link href="/shop?available=quote" className={cn(isLg ? linkClass : chipClass, FOCUS_RING)}>
        {t("header.askForQuotation")}
      </Link>
    </>
  );

  const wordmark = (
    <Link
      href="/shop"
      className={cn("font-display text-xl font-light text-oboya-blue-dark", FOCUS_RING)}
    >
      {t("header.shop")}
    </Link>
  );

  return (
    <div className="sticky top-16 z-30 border-b border-border/60 bg-white/95 shadow-sm backdrop-blur-md md:top-[4.5rem]">
      <Container size="wide">
        <nav aria-label={t("header.navLabel")}>
          {isLg ? (
            <>
              <div className="flex items-center gap-4 pt-3 pb-2">
                {wordmark}
                <ShopSearch className="max-w-3xl flex-1" />
                <div className="ml-auto flex items-center gap-1">
                  <IconButton href="/shop/favorites" label={favoritesLabel}>
                    <Heart className="size-5" aria-hidden />
                    <Badge count={favoriteCount} />
                  </IconButton>
                  {rfqEnabled ? (
                    <IconButton onClick={() => setCartOpen(true)} label={quoteLabel}>
                      <ShoppingBag className="size-5" aria-hidden />
                      <Badge count={itemCount} />
                    </IconButton>
                  ) : null}
                </div>
              </div>
              <div className="flex items-center gap-2 pb-3">
                <CategoriesPopover />
                {quickLinks}
                <div className="ml-auto flex items-center gap-3">
                  <CountrySelector className={COMPACT_SELECT} />
                  <CurrencySelector className={COMPACT_SELECT} />
                </div>
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-2 py-2">
              <div className="flex items-center gap-1">
                {wordmark}
                <div className="ml-auto flex items-center">
                  <IconButton onClick={() => setMarketOpen(true)} label={t("header.marketSettings")}>
                    <Globe className="size-5" aria-hidden />
                  </IconButton>
                  <IconButton href="/shop/favorites" label={favoritesLabel}>
                    <Heart className="size-5" aria-hidden />
                    <Badge count={favoriteCount} />
                  </IconButton>
                  {rfqEnabled ? (
                    <IconButton onClick={() => setCartOpen(true)} label={quoteLabel}>
                      <ShoppingBag className="size-5" aria-hidden />
                      <Badge count={itemCount} />
                    </IconButton>
                  ) : null}
                </div>
              </div>
              <ShopSearch className="w-full" />
              <div
                inert={chipsHidden}
                className={cn(
                  "grid transition-[grid-template-rows,margin] duration-200 motion-reduce:transition-none",
                  // -mt-2 cancels the parent's gap so the collapsed row takes no space at all.
                  chipsHidden ? "-mt-2 grid-rows-[0fr]" : "grid-rows-[1fr]"
                )}
              >
                <div className={cn("min-h-0 overflow-hidden", chipsHidden && "h-0")}>
                <div className="-mx-[var(--container-padding)] flex snap-x gap-2 overflow-x-auto px-[var(--container-padding)] pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {onListing ? (
                  <button type="button" onClick={() => setFilterDrawerOpen(true)} className={cn(chipClass, FOCUS_RING)}>
                    <SlidersHorizontal className="size-4" aria-hidden />
                    {t("filters")}
                    {activeFilterCount > 0 ? (
                      <span className="rounded-full bg-oboya-green px-1.5 text-[10px] font-semibold text-white">
                        {activeFilterCount}
                      </span>
                    ) : null}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setCategoriesOpen(true)}
                  aria-haspopup="dialog"
                  aria-expanded={categoriesOpen}
                  className={cn(chipClass, "border-oboya-blue bg-oboya-blue text-white hover:bg-oboya-blue-dark", FOCUS_RING)}
                >
                  {t("header.allCategories")}
                </button>
                {quickLinks}
              </div>
                </div>
              </div>
            </div>
          )}
        </nav>
      </Container>
      <CategoriesDrawer open={categoriesOpen && !isLg} onClose={() => setCategoriesOpen(false)} />
      <MarketSheet open={marketOpen && !isLg} onClose={() => setMarketOpen(false)} />
    </div>
  );
}
