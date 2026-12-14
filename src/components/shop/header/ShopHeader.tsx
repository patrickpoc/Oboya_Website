"use client";

import { Globe, Heart, House, ShoppingBag, SlidersHorizontal } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { Container } from "@/components/ui/container";
import { CountryFlag } from "@/components/ui/country-flag";
import { useShop } from "@/contexts/ShopContext";
import { useFavorites } from "@/lib/shop/favorites";
import { isGlobalMarket } from "@/lib/shop/global-market";
import { AccountMenu } from "@/components/shop/header/AccountMenu";
import { CategoriesDrawer, CategoriesPopover } from "@/components/shop/header/CategoriesMenu";
import { MarketSheet } from "@/components/shop/header/MarketSheet";
import { ShopSearch } from "@/components/shop/header/ShopSearch";
import { useIsLg, useIsMd } from "@/components/shop/header/use-is-lg";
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

/** Mobile/tablet chip: one row of scrollable, equal-height pills. */
const chipClass =
  "inline-flex h-10 shrink-0 snap-start items-center gap-1.5 rounded-full border border-border bg-white px-3.5 text-sm font-medium whitespace-nowrap text-oboya-blue-dark hover:border-oboya-green/50 hover:bg-oboya-soft-white";

/** Mobile market chip: flag/globe + country (and currency) that opens the market sheet. */
function MarketChip({ onClick }: { onClick: () => void }) {
  const t = useTranslations("shop");
  const { countryCode, countries, currency, isAllCountries, shopConfig } = useShop();
  const country = countries.find((item) => item.code === countryCode);
  const global = countryCode ? isGlobalMarket(countryCode, shopConfig.market.globalCountryCode) : false;
  const name = isAllCountries || !country ? t("allCountries") : global ? t("globalMarket") : country.name;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={t("header.marketSettings")}
      className={cn(chipClass, "max-w-[60vw]", FOCUS_RING)}
    >
      {country && !global && !isAllCountries ? (
        <span className="h-3.5 w-5 shrink-0 overflow-hidden rounded-[2px] border border-border/40" aria-hidden>
          <CountryFlag code={country.code} style={{ width: 20, height: 14, display: "block" }} />
        </span>
      ) : (
        <Globe className="size-4 shrink-0 text-oboya-blue" aria-hidden />
      )}
      <span className="min-w-0 truncate">{name}</span>
      {!isAllCountries && currency ? (
        <span className="shrink-0 text-xs text-muted-foreground">{currency}</span>
      ) : null}
    </button>
  );
}

interface ShopHeaderProps {
  /** Show the "Back to home" link. Off on the shop landing itself. */
  showHome?: boolean;
}

/**
 * Sticky shop header: search, favorites, quote list, categories and quick links.
 * Mount it once per shop page, above the content.
 */
export function ShopHeader({ showHome = true }: ShopHeaderProps = {}) {
  const t = useTranslations("shop");
  const pathname = usePathname();
  const isLg = useIsLg();
  const isMd = useIsMd();
  const { itemCount, setCartOpen, activeFilterCount, setFilterDrawerOpen, shopConfig } = useShop();
  const rfqEnabled = shopConfig.rfq.enabled;
  const ql = shopConfig.header.quickLinks;
  const { count: favoriteCount } = useFavorites();
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [marketOpen, setMarketOpen] = useState(false);
  const onListing = pathname === "/shop";

  const quoteLabel = itemCount > 0 ? t("header.quoteListWithCount", { count: itemCount }) : t("header.quoteList");
  const favoritesLabel =
    favoriteCount > 0 ? t("header.favoritesWithCount", { count: favoriteCount }) : t("header.favorites");

  const quickLinks = (
    <>
      {ql.offers ? (
        <Link href="/shop?offer=1" className={cn(isLg ? linkClass : chipClass, FOCUS_RING)}>
        {t("header.offers")}
      </Link>
      ) : null}
      {ql.bestSellers ? (
        <Link href="/shop#best-sellers" className={cn(isLg ? linkClass : chipClass, FOCUS_RING)}>
        {t("header.bestSellers")}
      </Link>
      ) : null}
      {ql.quote ? (
        <Link href="/shop?available=quote" className={cn(isLg ? linkClass : chipClass, FOCUS_RING)}>
        {t("header.askForQuotation")}
      </Link>
      ) : null}
    </>
  );

  const wordmark = (
    <Link
      href="/shop"
      className={cn(
        "inline-flex h-10 items-center gap-2 rounded-full border border-border bg-white px-3.5 text-sm font-medium text-oboya-blue-dark hover:border-oboya-blue hover:text-oboya-blue",
        FOCUS_RING
      )}
    >
      <House className="size-4" aria-hidden />
      {t("header.backToShop")}
    </Link>
  );

  const icons = (
    <>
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
      <AccountMenu desktop={isLg} />
    </>
  );

  return (
    <div className="relative z-30 border-b border-border/60 bg-white/95 shadow-sm backdrop-blur-md md:sticky md:top-[4.5rem]">
      <Container size="wide">
        <nav aria-label={t("header.navLabel")}>
          {isLg ? (
            <>
              <div className="flex items-center gap-4 pt-3 pb-2">
                {showHome ? wordmark : null}
                <ShopSearch className={showHome ? "max-w-3xl flex-1" : "flex-1"} />
                <div className="ml-auto flex items-center gap-1">{icons}</div>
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
            <div className="flex flex-col gap-2 pt-2 pb-2.5">
              <div className="flex items-center gap-1">
                <ShopSearch className="min-w-0 flex-1" />
                <div className="-mr-2 flex shrink-0 items-center">{icons}</div>
              </div>
              <div className="-mx-[var(--container-padding)] flex snap-x scroll-pl-[var(--container-padding)] gap-2 overflow-x-auto px-[var(--container-padding)] pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:relative md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
                {isMd ? (
                  <CategoriesPopover
                    fullWidth
                    triggerClassName={cn(chipClass, "border-oboya-blue bg-oboya-blue text-white hover:bg-oboya-blue-dark")}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setCategoriesOpen(true)}
                    aria-haspopup="dialog"
                    aria-expanded={categoriesOpen}
                    className={cn(chipClass, "border-oboya-blue bg-oboya-blue text-white hover:bg-oboya-blue-dark", FOCUS_RING)}
                  >
                    {t("header.allCategories")}
                  </button>
                )}
                {onListing ? (
                  <button type="button" onClick={() => setFilterDrawerOpen(true)} className={cn(chipClass, FOCUS_RING)}>
                    <SlidersHorizontal className="size-4" aria-hidden />
                    {t("filters")}
                    {activeFilterCount > 0 ? (
                      <span className="rounded-full bg-oboya-green px-1.5 text-[10px] font-semibold text-oboya-blue-dark">
                        {activeFilterCount}
                      </span>
                    ) : null}
                  </button>
                ) : null}
                <MarketChip onClick={() => setMarketOpen(true)} />
                {showHome ? (
                  <Link href="/shop" className={cn(chipClass, FOCUS_RING)}>
                    <House className="size-4" aria-hidden />
                    {t("header.backToShop")}
                  </Link>
                ) : null}
                {quickLinks}
              </div>
            </div>
          )}
        </nav>
      </Container>
      <CategoriesDrawer open={categoriesOpen && !isMd} onClose={() => setCategoriesOpen(false)} />
      <MarketSheet open={marketOpen && !isLg} onClose={() => setMarketOpen(false)} />
    </div>
  );
}
