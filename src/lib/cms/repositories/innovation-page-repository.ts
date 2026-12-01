import type { CmsLocale, LocalizedString } from "@/lib/cms/types";
import { sanitizeSiteImageUrl } from "@/lib/cms/media-url";
import en from "../../../../messages/en/innovationPage.json";
import ptBR from "../../../../messages/pt-BR/innovationPage.json";
import es from "../../../../messages/es/innovationPage.json";
import zhCN from "../../../../messages/zh-CN/innovationPage.json";

export interface InnovationValueItem {
  title: LocalizedString;
  body: LocalizedString;
  imageAlt: LocalizedString;
  image: string;
}

export interface InnovationFeaturedItem extends InnovationValueItem {
  /** Internal path ("/shop") or https URL. */
  href: string;
}

export interface InnovationPageSettings {
  metaTitle: LocalizedString;
  heroTitle: LocalizedString;
  heroBody: LocalizedString;
  heroImage: string;
  valueTitle: LocalizedString;
  valueItems: InnovationValueItem[];
  featuredTitle: LocalizedString;
  featuredLearnMore: LocalizedString;
  featuredItems: InnovationFeaturedItem[];
  commitmentTitle: LocalizedString;
  commitmentBody: LocalizedString;
  commitmentCta: LocalizedString;
  commitmentImage: string;
  updatedAt: string;
}

/** Localized view of the settings for one locale (what the public page renders). */
export interface InnovationPageContent {
  metaTitle: string;
  heroTitle: string;
  heroBody: string;
  heroImage: string;
  valueTitle: string;
  valueItems: Array<{ title: string; body: string; imageAlt: string; image: string }>;
  featuredTitle: string;
  featuredLearnMore: string;
  featuredItems: Array<{ title: string; body: string; imageAlt: string; image: string; href: string }>;
  commitmentTitle: string;
  commitmentBody: string;
  commitmentCta: string;
  commitmentImage: string;
}

const LOCALES: CmsLocale[] = ["en", "pt-BR", "es", "zh-CN"];
const MAX_SHORT = 300;
const MAX_LONG = 3000;
const MAX_HREF = 500;

type Messages = typeof en;
const MESSAGES: Record<CmsLocale, Messages> = { "en": en, "pt-BR": ptBR, "es": es, "zh-CN": zhCN };

function L(pick: (m: Messages) => string): LocalizedString {
  return Object.fromEntries(LOCALES.map((l) => [l, pick(MESSAGES[l])])) as unknown as LocalizedString;
}

const VALUE_IMAGES = [
  "/assets/innovation/practical-innovation.jpg",
  "/assets/innovation/operational-efficiency.jpg",
  "/assets/innovation/responsible-progress.jpg",
];
const FEATURED_IMAGES = [
  "/assets/innovation/oboya-terra.jpg",
  "/assets/innovation/bioglitter.jpg",
  "/assets/homepage/wheel-harvest.jpg",
];
const FEATURED_HREFS = ["/oboya-terra", "/shop", "/solutions"];
const HERO_IMAGE = "/assets/homepage/greenhouse-technology.webp";
const COMMITMENT_IMAGE = "/assets/homepage/solutions-integrated.jpg";

export const DEFAULT_INNOVATION_PAGE_SETTINGS: InnovationPageSettings = {
  metaTitle: L((m) => m.metaTitle),
  heroTitle: L((m) => m.heroTitle),
  heroBody: L((m) => m.heroBody),
  heroImage: HERO_IMAGE,
  valueTitle: L((m) => m.value.title),
  valueItems: VALUE_IMAGES.map((image, i) => ({
    title: L((m) => m.value.items[i].title),
    body: L((m) => m.value.items[i].body),
    imageAlt: L((m) => m.value.items[i].imageAlt),
    image,
  })),
  featuredTitle: L((m) => m.featured.title),
  featuredLearnMore: L((m) => m.featured.learnMore),
  featuredItems: FEATURED_IMAGES.map((image, i) => ({
    title: L((m) => m.featured.items[i].title),
    body: L((m) => m.featured.items[i].body),
    imageAlt: L((m) => m.featured.items[i].imageAlt),
    image,
    href: FEATURED_HREFS[i],
  })),
  commitmentTitle: L((m) => m.commitment.title),
  commitmentBody: L((m) => m.commitment.body),
  commitmentCta: L((m) => m.commitment.cta),
  commitmentImage: COMMITMENT_IMAGE,
  updatedAt: "",
};

const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

/** Blank or missing locales fall back to the default for that locale. */
function localized(value: unknown, fallback: LocalizedString, max: number): LocalizedString {
  const source = obj(value);
  const out = {} as LocalizedString;
  for (const locale of LOCALES) {
    const raw = source[locale];
    out[locale] = typeof raw === "string" && raw.trim() ? raw.slice(0, max) : fallback[locale];
  }
  return out;
}

function image(value: unknown, fallback: string): string {
  return sanitizeSiteImageUrl(value) || fallback;
}

export function sanitizeInnovationHref(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const v = value.trim().slice(0, MAX_HREF);
  if (/^\/(?![/\\])/.test(v) || /^https:\/\/[^\s]+$/i.test(v)) return v;
  return fallback;
}

function items<T>(value: unknown, defaults: T[], one: (raw: Record<string, unknown>, d: T) => T): T[] {
  const list = Array.isArray(value) ? value : [];
  return defaults.map((d, i) => one(obj(list[i]), d));
}

export function normalizeInnovationPageSettings(raw: unknown): InnovationPageSettings {
  const src = obj(raw);
  const d = DEFAULT_INNOVATION_PAGE_SETTINGS;
  const valueItem = (r: Record<string, unknown>, def: InnovationValueItem): InnovationValueItem => ({
    title: localized(r.title, def.title, MAX_SHORT),
    body: localized(r.body, def.body, MAX_LONG),
    imageAlt: localized(r.imageAlt, def.imageAlt, MAX_SHORT),
    image: image(r.image, def.image),
  });
  return {
    metaTitle: localized(src.metaTitle, d.metaTitle, MAX_SHORT),
    heroTitle: localized(src.heroTitle, d.heroTitle, MAX_SHORT),
    heroBody: localized(src.heroBody, d.heroBody, MAX_LONG),
    heroImage: image(src.heroImage, d.heroImage),
    valueTitle: localized(src.valueTitle, d.valueTitle, MAX_SHORT),
    valueItems: items(src.valueItems, d.valueItems, valueItem),
    featuredTitle: localized(src.featuredTitle, d.featuredTitle, MAX_SHORT),
    featuredLearnMore: localized(src.featuredLearnMore, d.featuredLearnMore, MAX_SHORT),
    featuredItems: items(src.featuredItems, d.featuredItems, (r, def) => ({
      ...valueItem(r, def),
      href: sanitizeInnovationHref(r.href, def.href),
    })),
    commitmentTitle: localized(src.commitmentTitle, d.commitmentTitle, MAX_SHORT),
    commitmentBody: localized(src.commitmentBody, d.commitmentBody, MAX_LONG),
    commitmentCta: localized(src.commitmentCta, d.commitmentCta, MAX_SHORT),
    commitmentImage: image(src.commitmentImage, d.commitmentImage),
    // Set server-side on save; never taken from the client.
    updatedAt: "",
  };
}

/** Resolves the settings to plain strings for one locale. */
export function localizeInnovationPage(
  settings: InnovationPageSettings,
  locale: string
): InnovationPageContent {
  const l: CmsLocale = (LOCALES as string[]).includes(locale) ? (locale as CmsLocale) : "en";
  const s = settings;
  const text = (v: LocalizedString) => v[l] || v.en;
  const item = (i: InnovationValueItem) => ({
    title: text(i.title),
    body: text(i.body),
    imageAlt: text(i.imageAlt),
    image: i.image,
  });
  return {
    metaTitle: text(s.metaTitle),
    heroTitle: text(s.heroTitle),
    heroBody: text(s.heroBody),
    heroImage: s.heroImage,
    valueTitle: text(s.valueTitle),
    valueItems: s.valueItems.map(item),
    featuredTitle: text(s.featuredTitle),
    featuredLearnMore: text(s.featuredLearnMore),
    featuredItems: s.featuredItems.map((i) => ({ ...item(i), href: i.href })),
    commitmentTitle: text(s.commitmentTitle),
    commitmentBody: text(s.commitmentBody),
    commitmentCta: text(s.commitmentCta),
    commitmentImage: s.commitmentImage,
  };
}

let cache: InnovationPageSettings | null = null;

export function getInnovationPageSettings(): InnovationPageSettings {
  if (!cache) cache = normalizeInnovationPageSettings(undefined);
  return cache;
}

export function replaceInnovationPageSettingsCache(settings: InnovationPageSettings) {
  cache = {
    ...normalizeInnovationPageSettings(settings),
    updatedAt: typeof settings.updatedAt === "string" ? settings.updatedAt : "",
  };
}

export function saveInnovationPageSettings(settings: InnovationPageSettings): InnovationPageSettings {
  const updated = { ...normalizeInnovationPageSettings(settings), updatedAt: new Date().toISOString() };
  cache = updated;
  return updated;
}
