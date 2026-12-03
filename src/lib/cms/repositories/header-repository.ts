import { sanitizeSiteImageUrl } from "@/lib/cms/media-url";
import type { LocalizedString } from "@/lib/cms/types";
import { NAV_TEXT, FOOTER_TEXT } from "./site-chrome-text";
import {
  findInvalidLinks,
  localizedText,
  normalizeLinks,
  obj,
  sanitizeChromeHref,
  type ChromeLink,
} from "./site-chrome-shared";

export type HeaderLink = ChromeLink;

export interface HeaderSettings {
  /** "" = built-in /assets/logo.svg. */
  logoImage: string;
  /** Visible desktop links left of the logo. */
  leftLinks: HeaderLink[];
  /** Visible desktop links right of the logo (before the CTA). */
  rightLinks: HeaderLink[];
  /** Links inside the full menu sheet. */
  menuLinks: HeaderLink[];
  cta: { enabled: boolean; label: LocalizedString; shortLabel: LocalizedString; href: string };
  shopCta: { enabled: boolean; label: LocalizedString; shortLabel: LocalizedString; href: string };
  showLanguageSwitcher: boolean;
  updatedAt: string;
}

const link = (id: string, label: LocalizedString, href: string): HeaderLink => ({
  id,
  label: { ...label },
  href,
  enabled: true,
});

/** Mirrors getMainNavigation + Navbar + HeroMenuButton as hard-coded today. */
export function defaultHeaderSettings(): HeaderSettings {
  return {
    logoImage: "",
    leftLinks: [
      link("left-solutions", NAV_TEXT.solutions, "/solutions"),
      link("left-about", NAV_TEXT.about, "/about"),
    ],
    rightLinks: [
      link("right-faqs", NAV_TEXT.faqs, "/faqs"),
      link("right-shop", NAV_TEXT.shop, "/shop"),
    ],
    menuLinks: [
      link("menu-home", NAV_TEXT.home, "/"),
      link("menu-about", NAV_TEXT.aboutUs, "/about"),
      link("menu-solutions", NAV_TEXT.solutions, "/solutions"),
      link("menu-case-studies", NAV_TEXT.caseStudies, "/case-studies"),
      link("menu-innovation", NAV_TEXT.innovationWithPurpose, "/innovation-with-purpose"),
      link("menu-oboya-terra", NAV_TEXT.oboyaTerra, "/oboya-terra"),
      link("menu-blog", NAV_TEXT.blog, "/blog"),
      link("menu-newsroom", NAV_TEXT.newsroom, "/news"),
      link("menu-join-us", NAV_TEXT.joinUs, "/work"),
      link("menu-contact", NAV_TEXT.contactUs, "/contact"),
    ],
    cta: {
      enabled: true,
      label: { ...NAV_TEXT.contact },
      shortLabel: { ...FOOTER_TEXT.contact },
      href: "/contact",
    },
    shopCta: {
      enabled: true,
      label: { en: "Shop", "pt-BR": "Loja", es: "Tienda", "zh-CN": "商店" },
      shortLabel: { en: "Shop", "pt-BR": "Loja", es: "Tienda", "zh-CN": "商店" },
      href: "/shop",
    },
    showLanguageSwitcher: true,
    updatedAt: new Date().toISOString(),
  };
}

/** Tolerant: fills gaps with defaults, drops invalid links; never throws. */
export function normalizeHeaderSettings(input: unknown): HeaderSettings {
  const raw = obj(input);
  const d = defaultHeaderSettings();
  const cta = obj(raw.cta);
  const shopCta = obj(raw.shopCta);
  return {
    logoImage: sanitizeSiteImageUrl(raw.logoImage),
    leftLinks: normalizeLinks(raw.leftLinks, d.leftLinks, "left"),
    rightLinks: normalizeLinks(raw.rightLinks, d.rightLinks, "right"),
    menuLinks: normalizeLinks(raw.menuLinks, d.menuLinks, "menu"),
    cta: {
      enabled: cta.enabled !== false,
      label: localizedText(cta.label, d.cta.label),
      shortLabel: localizedText(cta.shortLabel, d.cta.shortLabel),
      href: sanitizeChromeHref(cta.href) || d.cta.href,
    },
    shopCta: {
      enabled: shopCta.enabled !== false,
      label: localizedText(shopCta.label, d.shopCta.label),
      shortLabel: localizedText(shopCta.shortLabel, d.shopCta.shortLabel),
      href: sanitizeChromeHref(shopCta.href) || d.shopCta.href,
    },
    showLanguageSwitcher: raw.showLanguageSwitcher !== false,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : new Date().toISOString(),
  };
}

/** Invalid link paths in a save payload (empty = ok). */
export function findHeaderInvalidLinks(input: unknown): string[] {
  const raw = obj(input);
  const bad = findInvalidLinks([
    { path: "leftLinks", value: raw.leftLinks },
    { path: "rightLinks", value: raw.rightLinks },
    { path: "menuLinks", value: raw.menuLinks },
  ]);
  if (raw.cta !== undefined && obj(raw.cta).enabled !== false && !sanitizeChromeHref(obj(raw.cta).href)) bad.push("cta.href");
  if (raw.shopCta !== undefined && obj(raw.shopCta).enabled !== false && !sanitizeChromeHref(obj(raw.shopCta).href)) bad.push("shopCta.href");
  return bad;
}

let cache: HeaderSettings | null = null;

export function getHeaderSettings(): HeaderSettings {
  if (!cache) cache = defaultHeaderSettings();
  return cache;
}

export function replaceHeaderSettingsCache(settings: HeaderSettings) {
  cache = normalizeHeaderSettings(settings);
}

export function saveHeaderSettings(settings: HeaderSettings): HeaderSettings {
  const updated = { ...normalizeHeaderSettings(settings), updatedAt: new Date().toISOString() };
  cache = updated;
  return updated;
}

export type PublicLink = { id: string; label: string; href: string };

const pick = (s: LocalizedString, locale: string) =>
  s[locale as keyof LocalizedString] || s.en;

const publicLinks = (links: HeaderLink[], locale: string): PublicLink[] =>
  links.filter((l) => l.enabled).map((l) => ({ id: l.id, label: pick(l.label, locale), href: l.href }));

/** Locale-resolved header for rendering: disabled links removed, labels in `locale` (en fallback). */
export function localizeHeader(settings: HeaderSettings, locale: string) {
  return {
    logoImage: settings.logoImage,
    leftLinks: publicLinks(settings.leftLinks, locale),
    rightLinks: publicLinks(settings.rightLinks, locale),
    menuLinks: publicLinks(settings.menuLinks, locale),
    cta: settings.cta.enabled
      ? { label: pick(settings.cta.label, locale), shortLabel: pick(settings.cta.shortLabel, locale), href: settings.cta.href }
      : null,
    shopCta: settings.shopCta.enabled
      ? { label: pick(settings.shopCta.label, locale), shortLabel: pick(settings.shopCta.shortLabel, locale), href: settings.shopCta.href }
      : null,
    showLanguageSwitcher: settings.showLanguageSwitcher,
  };
}
