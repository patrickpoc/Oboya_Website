"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { motion, AnimatePresence } from "framer-motion";
import { Logo } from "@/components/brand/Logo";
import { buttonVariants } from "@/components/ui/button";
import { getMainNavigation } from "@/constants/navigation";
import { ChromeLink } from "@/components/layouts/ChromeLink";
import type { readSiteHeader } from "@/lib/cms/readers";
import type { NavItem } from "@/types";
import { useScrollPosition } from "@/hooks/use-scroll-position";
import { cn } from "@/lib/utils";
import { LanguageSwitcher } from "@/components/layouts/navbar/NavLanguage";
import {
  usePastTransitionMarker,
  useStoryExitHandoff,
} from "@/components/layouts/navbar/useNavChrome";
import { NavDropdown } from "@/components/layouts/navbar/DesktopNav";
import { HeroMenuButton } from "@/components/layouts/navbar/MobileNav";

/** Shared bar geometry so the menu button sits identically on every variant. */
const NAV_BAR =
  "grid h-16 w-full grid-cols-[1fr_auto_1fr] items-center px-[var(--nav-padding-x)] md:h-[4.5rem] md:px-8 lg:px-10";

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

export function Navbar({
  transparent = true,
  persistTransparent = false,
  variant = "default",
  solidTone = "light",
  storyExitId = "about-continue",
  header,
}: NavbarProps) {
  const t = useTranslations();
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
  // Visible text links: Solutions · About | logo | FAQ · Shop. Everything else lives in the menu sheet.
  const pick = (hrefs: string[]) =>
    hrefs.flatMap((h) => mainNavigation.filter((item) => item.href === h));
  const withChildren = (links: { label: string; href: string }[]): NavItem[] =>
    links.map((l) => ({
      label: l.label,
      href: l.href,
      children: mainNavigation.find((item) => item.href === l.href)?.children,
    }));
  const leftNav = header ? withChildren(header.leftLinks) : pick(["/solutions", "/about"]);
  const rightNav = header ? withChildren(header.rightLinks) : pick(["/faqs", "/shop"]);
  const cta = header
    ? header.cta
    : { label: t("nav.contact"), shortLabel: t("footer.contact"), href: "/contact" };
  const showLang = header ? header.showLanguageSwitcher : true;
  const menuLinks = header?.menuLinks;
  const logoSrc = header?.logoImage || undefined;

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
        className={NAV_BAR}
        aria-label={t("nav.mainNav")}
      >
        <div className="flex items-center gap-5 justify-self-start xl:gap-8">
          {menuButton("dark")}
          <div className="hidden items-center gap-5 lg:flex xl:gap-8">
            {leftNav.map((item) => (
              <NavDropdown
                key={item.href}
                item={item}
                light={false}
                align="start"
              />
            ))}
          </div>
        </div>

        <Logo
          src={logoSrc}
          variant="default"
          priority
          className="col-start-2 justify-self-center"
        />

        <div className="flex items-center justify-end gap-2 justify-self-end sm:gap-3">
          <div className="hidden items-center gap-5 lg:flex xl:gap-8">
            {rightNav.map((item) => (
              <NavDropdown
                key={item.href}
                item={item}
                light={false}
                align="end"
              />
            ))}
            {cta && (
              <ChromeLink
                href={cta.href}
                className={buttonVariants({
                  size: "cta",
                  className: "bg-oboya-blue-dark text-white hover:bg-oboya-blue",
                })}
              >
                {cta.label}
              </ChromeLink>
            )}
            {showLang && <LanguageSwitcher light={false} />}
          </div>

          <div className="flex items-center gap-1 sm:gap-2 lg:hidden">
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
                  <div className="hidden items-center gap-5 lg:flex xl:gap-8">
                    {leftNav.map((item) => (
                      <NavDropdown
                        key={item.href}
                        item={item}
                        light
                        align="start"
                      />
                    ))}
                  </div>
                </div>

                <Logo
                  src={logoSrc}
                  variant="light"
                  priority
                  className="col-start-2 justify-self-center"
                />

                <div className="flex items-center justify-end gap-2 justify-self-end sm:gap-3">
                  <div className="hidden items-center gap-5 lg:flex xl:gap-8">
                    {rightNav.map((item) => (
                      <NavDropdown
                        key={item.href}
                        item={item}
                        light
                        align="end"
                      />
                    ))}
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
                className={cn("pointer-events-auto", NAV_BAR)}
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
                  className="col-start-2 justify-self-center"
                />
                <div className="min-w-0 justify-self-end">
                  {cta && (
                    <ChromeLink
                      href={cta.href}
                      className={buttonVariants({
                        size: "cta",
                        variant: "outline",
                        className:
                          "max-sm:h-8 max-sm:min-h-8 max-sm:px-2.5 max-sm:text-[0.625rem] max-sm:tracking-[0.08em] border-white bg-transparent text-white hover:bg-white/10 hover:text-white",
                      })}
                    >
                      <span className="sm:hidden">{cta.shortLabel}</span>
                      <span className="hidden sm:inline">{cta.label}</span>
                    </ChromeLink>
                  )}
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
        className={NAV_BAR}
        aria-label={t("nav.mainNav")}
      >
        <div className="flex items-center gap-5 justify-self-start xl:gap-8">
          {menuButton(useLightChrome ? "light" : "dark")}
          <div className="hidden items-center gap-5 lg:flex xl:gap-8">
            {leftNav.map((item) => (
              <NavDropdown
                key={item.href}
                item={item}
                light={useLightChrome}
                align="start"
              />
            ))}
          </div>
        </div>

        <Logo
          src={logoSrc}
          variant={useLightChrome ? "light" : "default"}
          priority
          className="col-start-2 justify-self-center"
        />

        <div className="hidden items-center gap-5 justify-self-end lg:flex xl:gap-8">
          {rightNav.map((item) => (
            <NavDropdown
              key={item.href}
              item={item}
              light={useLightChrome}
              align="end"
            />
          ))}
          {cta && (
            <ChromeLink
              href={cta.href}
              className={buttonVariants({
                size: "cta",
                className: "bg-oboya-green text-white hover:bg-oboya-green/90",
              })}
            >
              {cta.label}
            </ChromeLink>
          )}
          {showLang && <LanguageSwitcher light={useLightChrome} />}
        </div>

        <div className="col-start-3 flex items-center justify-end gap-1 sm:gap-2 lg:hidden">
          {showLang && <LanguageSwitcher light={useLightChrome} />}
        </div>
      </nav>
    </header>
  );
}
