"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { usePathname } from "@/i18n/navigation";
import { ShoppingCart } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Logo } from "@/components/brand/Logo";
import { buttonVariants } from "@/components/ui/button";
import { getMainNavigation } from "@/constants/navigation";
import { ChromeLink } from "@/components/layouts/ChromeLink";
import type { readSiteHeader } from "@/lib/cms/readers";
import { useScrollPosition } from "@/hooks/use-scroll-position";
import { cn } from "@/lib/utils";
import { LanguageSwitcher } from "@/components/layouts/navbar/NavLanguage";
import {
  usePastTransitionMarker,
  useStoryExitHandoff,
} from "@/components/layouts/navbar/useNavChrome";
import { HeroMenuButton } from "@/components/layouts/navbar/MobileNav";
import { InlineNavLinks } from "@/components/layouts/navbar/DesktopNav";

/** Shared bar geometry so the menu button sits identically on every variant. */
const NAV_BAR =
  "grid h-16 w-full grid-cols-[1fr_auto_1fr] items-center px-[var(--nav-padding-x)] md:h-[4.5rem] md:px-8 lg:px-10";

/** Solid bars at lg+: menu, logo, inline links, actions (logo no longer centered). */
const NAV_BAR_INLINE = `${NAV_BAR} lg:grid-cols-[auto_auto_1fr_auto] lg:gap-x-6`;
const LOGO_INLINE = "col-start-2 justify-self-center lg:justify-self-start";

/** Preview flag: show inline nav links over the transparent home hero bar at lg+. Set false to revert. */
const HOME_TOP_INLINE_NAV = true;

export type SiteHeaderData = Awaited<ReturnType<typeof readSiteHeader>>;

interface NavbarProps {
  /** CMS header (readSiteHeader). Falls back to the built-in navigation when omitted. */
  header?: SiteHeaderData;
  transparent?: boolean;
  persistTransparent?: boolean;
  /**
   * Homepage: transparent hero chrome → light full nav after the
   * hero category pill marker (scroll guide only).
   * Storytelling: dark bar over timeline → light home-style bar after exit.
   */
  variant?: "default" | "minimal" | "storytelling";
  /** Solid header palette when not in overlay mode. */
  solidTone?: "light" | "dark";
  /** Element id that ends storytelling (default: about-continue). */
  storyExitId?: string;
}

const SHOP_LIGHT = "border-white bg-transparent text-white hover:bg-white/10 hover:text-white";

function ShopButton({
  cta,
  className,
  variant,
}: {
  cta: { label: string; shortLabel: string; href: string };
  className: string;
  variant?: "outline";
}) {
  return (
    <ChromeLink
      href={cta.href}
      className={cn(
        buttonVariants({ size: "cta", variant }),
        "gap-1.5 max-lg:aspect-square max-lg:px-0 max-sm:h-10 max-sm:min-h-10 max-sm:px-2 max-sm:text-[0.625rem] max-sm:tracking-[0.08em]",
        className,
      )}
    >
      <ShoppingCart className="size-4 shrink-0" aria-hidden />
      <span className="max-lg:sr-only">{cta.label}</span>
    </ChromeLink>
  );
}

const ACCOUNT_ROUTE = /^\/(shop|checkout|account)(\/|$)/;

export function Navbar({
  transparent = true,
  persistTransparent = false,
  variant = "default",
  solidTone = "light",
  storyExitId = "about-continue",
  header,
}: NavbarProps) {
  const t = useTranslations();
  const onAccountArea = ACCOUNT_ROUTE.test(usePathname());
  const isScrolled = useScrollPosition(40);
  const pastMarker = usePastTransitionMarker("hero");
  const pastStoryExit = useStoryExitHandoff(storyExitId);
  const [mobileOpen, setMobileOpen] = useState(false);

  const isMinimal = variant === "minimal";
  const isStorytelling = variant === "storytelling";
  /** Image 2: light full nav after leaving the hero pill guide */
  const showSolidHome = isMinimal && pastMarker;
  /** Light home-style bar after leaving the storytelling pin */
  const showLightAfterStory = isStorytelling && pastStoryExit;

  const isSolid = isMinimal
    ? showSolidHome
    : isStorytelling
      ? true
      : persistTransparent
        ? false
        : !transparent || isScrolled;
  const isOverlay = !isSolid && (transparent || isMinimal);
  const isDarkSolid = isSolid && solidTone === "dark" && !showLightAfterStory;
  const useLightChrome = isOverlay || isDarkSolid;

  const mainNavigation = getMainNavigation((key) => t(key));
  const inlineItems = mainNavigation.filter((item) => item.href !== "/shop");
  const cta = header
    ? header.cta
    : { label: t("nav.contact"), shortLabel: t("footer.contact"), href: "/contact" };
  const shopCta = header
    ? header.shopCta
    : { label: t("nav.shop"), shortLabel: t("nav.shop"), href: "/shop" };
  const showLang = header ? header.showLanguageSwitcher : true;
  const menuLinks = header?.menuLinks;
  const logoSrc = header?.logoImage || undefined;

  /** Shop/checkout/account: the shop header owns the quotation + account icons, so hide the navbar cart. */
  const shopSlot = (className: string, variant?: "outline") =>
    onAccountArea ? null : shopCta && <ShopButton cta={shopCta} className={className} variant={variant} />;

  const menuButton = (tone: "light" | "dark") => (
    <HeroMenuButton
      open={mobileOpen}
      onOpenChange={setMobileOpen}
      mainNavigation={mainNavigation}
      menuLinks={menuLinks}
      showLanguageSwitcher={showLang}
      tone={tone}
    />
  );

  const lightSolidNav = (
    <motion.header
      key="solid-nav"
      initial={{ y: "-110%" }}
      animate={{ y: 0 }}
      exit={{ y: "-110%" }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      className="fixed inset-x-0 top-0 z-50 border-b border-oboya-blue-dark/8 bg-oboya-soft-white shadow-[var(--shadow-nav)]"
    >
      <nav
        className={NAV_BAR_INLINE}
        aria-label={t("nav.mainNav")}
      >
        <div className="flex items-center gap-5 justify-self-start xl:gap-8">
          {menuButton("dark")}
        </div>

        <Logo
          src={logoSrc}
          variant="default"
          priority
          className={LOGO_INLINE}
        />

        <InlineNavLinks items={inlineItems} />

        <div className="flex items-center justify-end gap-2 justify-self-end sm:gap-3 lg:col-start-4">
          <div className="hidden items-center gap-5 lg:flex xl:gap-8">
            {shopSlot("bg-oboya-green text-oboya-blue-dark hover:bg-oboya-green-light")}
            {cta && (
              <ChromeLink
                href={cta.href}
                className={cn(buttonVariants({ size: "cta" }), "bg-oboya-green text-oboya-blue-dark hover:bg-oboya-green-light")}
              >
                {cta.label}
              </ChromeLink>
            )}
            {showLang && <LanguageSwitcher light={false} />}
          </div>

          <div className="flex items-center gap-1 sm:gap-2 lg:hidden">
            {shopSlot("bg-oboya-green text-oboya-blue-dark hover:bg-oboya-green-light")}
            {showLang && <LanguageSwitcher light={false} />}
          </div>
        </div>
      </nav>
    </motion.header>
  );

  /* ——— About storytelling: dark bar → light home-style bar on exit ——— */
  if (isStorytelling) {
    return (
      <>
        <AnimatePresence>
          {!showLightAfterStory && (
            <motion.header
              key="story-dark-nav"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="fixed inset-x-0 top-0 z-50 border-b border-white/10 bg-oboya-blue-dark"
            >
              <nav
                className={NAV_BAR}
                aria-label={t("nav.mainNav")}
              >
                <div className="flex items-center gap-5 justify-self-start xl:gap-8">
                  {menuButton("light")}
                </div>

                <Logo
                  src={logoSrc}
                  variant="light"
                  priority
                  className="col-start-2 justify-self-center"
                />

                <div className="flex items-center justify-end gap-2 justify-self-end sm:gap-3">
                  <div className="hidden items-center gap-5 lg:flex xl:gap-8">
                    {shopSlot(SHOP_LIGHT, "outline")}
                    {cta && (
                      <ChromeLink
                        href={cta.href}
                        className={buttonVariants({
                          size: "cta",
                          variant: "outline",
                          className:
                            "border-white bg-transparent text-white hover:bg-white/10 hover:text-white",
                        })}
                      >
                        {cta.label}
                      </ChromeLink>
                    )}
                    {showLang && <LanguageSwitcher light />}
                  </div>

                  <div className="flex items-center gap-1 sm:gap-2 lg:hidden">
                    {shopSlot(SHOP_LIGHT, "outline")}
                    {showLang && <LanguageSwitcher light />}
                  </div>
                </div>
              </nav>
            </motion.header>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {showLightAfterStory && lightSolidNav}
        </AnimatePresence>
      </>
    );
  }

  /* ——— Homepage: transparent (img 1) → light full nav (img 2) ——— */
  if (isMinimal) {
    return (
      <>
        {/* Image 1 — transparent over hero (returns when scrolling back up) */}
        <AnimatePresence>
          {!showSolidHome && (
            <motion.header
              key="hero-nav"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-none fixed inset-x-0 top-0 z-50 bg-transparent"
            >
              <nav
                className={cn(
                  "pointer-events-auto",
                  NAV_BAR,
                  "max-[359px]:grid-cols-[auto_1fr_auto]",
                  HOME_TOP_INLINE_NAV && "lg:grid-cols-[auto_auto_1fr_auto] lg:gap-x-6",
                )}
                aria-label={t("nav.mainNav")}
              >
                <div className="min-w-0 justify-self-start">
                  <HeroMenuButton
                    open={mobileOpen}
                    onOpenChange={setMobileOpen}
                    mainNavigation={mainNavigation}
                    menuLinks={menuLinks}
                    showLanguageSwitcher={showLang}
                  />
                </div>
                <Logo
                  src={logoSrc}
                  variant="light"
                  priority
                  className={cn(
                    "col-start-2 justify-self-center max-[420px]:[&_img]:h-6 max-[380px]:[&_img]:h-5",
                    HOME_TOP_INLINE_NAV && "lg:justify-self-start",
                  )}
                />
                {HOME_TOP_INLINE_NAV && (
                  <InlineNavLinks
                    items={inlineItems}
                    light
                    className="[&_a]:[text-shadow:0_1px_6px_rgb(1_32_63/55%)]"
                  />
                )}
                <div className={cn("min-w-0 justify-self-end", HOME_TOP_INLINE_NAV && "lg:col-start-4")}>
                  <div className="flex items-center gap-1.5 sm:gap-2">
                    {shopSlot(SHOP_LIGHT, "outline")}
                    {cta && (
                    <ChromeLink
                      href={cta.href}
                      className={buttonVariants({
                        size: "cta",
                        variant: "outline",
                        className:
                          "max-sm:h-10 max-sm:min-h-10 max-sm:px-2 max-sm:text-[0.625rem] max-sm:tracking-[0.08em] border-white bg-transparent text-white hover:bg-white/10 hover:text-white",
                      })}
                    >
                      <span className="sm:hidden">{cta.shortLabel}</span>
                      <span className="hidden sm:inline">{cta.label}</span>
                    </ChromeLink>
                  )}
                  </div>
                </div>
              </nav>
            </motion.header>
          )}
        </AnimatePresence>

        {/* Image 2 — light bar; exits upward when returning to hero */}
        <AnimatePresence>{showSolidHome && lightSolidNav}</AnimatePresence>
      </>
    );
  }

  /* ——— Default site navbar ——— */
  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-[100] transition-[background-color,border-color,box-shadow] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]",
        isSolid
          ? isDarkSolid
            ? "border-b border-white/10 bg-oboya-blue-dark"
            : "border-b border-border/60 bg-white/95 shadow-[var(--shadow-nav)] backdrop-blur-md"
          : persistTransparent
            ? "border-b border-transparent bg-transparent"
            : "border-b border-white/12 bg-oboya-blue-dark/40 shadow-[0_4px_30px_rgb(1_32_63/20%)] backdrop-blur-2xl backdrop-saturate-150",
      )}
    >
      <nav
        className={NAV_BAR_INLINE}
        aria-label={t("nav.mainNav")}
      >
        <div className="flex items-center gap-5 justify-self-start xl:gap-8">
          {menuButton(useLightChrome ? "light" : "dark")}
        </div>

        <Logo
          src={logoSrc}
          variant={useLightChrome ? "light" : "default"}
          priority
          className={LOGO_INLINE}
        />

        {isSolid && <InlineNavLinks items={inlineItems} light={useLightChrome} />}

        <div className="hidden items-center gap-5 justify-self-end lg:col-start-4 lg:flex xl:gap-8">
          {shopSlot("bg-oboya-green text-oboya-blue-dark hover:bg-oboya-green-light")}
          {cta && (
            <ChromeLink
              href={cta.href}
              className={cn(buttonVariants({ size: "cta" }), "bg-oboya-green text-oboya-blue-dark hover:bg-oboya-green-light")}
            >
              {cta.label}
            </ChromeLink>
          )}
          {showLang && <LanguageSwitcher light={useLightChrome} />}
        </div>

        <div className="col-start-3 flex items-center justify-end gap-1 sm:gap-2 lg:hidden">
          {shopSlot("bg-oboya-green text-oboya-blue-dark hover:bg-oboya-green-light")}
          {showLang && <LanguageSwitcher light={useLightChrome} />}
        </div>
      </nav>
    </header>
  );
}
