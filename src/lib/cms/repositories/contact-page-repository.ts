import { sanitizeSiteImageUrl } from "@/lib/cms/media-url";
import type { CmsLocale, LocalizedString } from "@/lib/cms/types";
import {
  CONTACT_PAGE_DEFAULT_FILTERS,
  CONTACT_PAGE_DEFAULT_TEXT,
  CONTACT_PAGE_TEXT_KEYS,
} from "@/lib/cms/repositories/contact-page-defaults";

export { CONTACT_PAGE_DEFAULT_FILTERS, CONTACT_PAGE_DEFAULT_TEXT, CONTACT_PAGE_TEXT_KEYS };

export type ContactPageTextKey = (typeof CONTACT_PAGE_TEXT_KEYS)[number];

/** Region tab of the public team section. `id` is the stable slug stored in `ContactPerson.region`. */
export type ContactPageFilter = { id: string; label: LocalizedString; enabled: boolean };

export const CONTACT_PAGE_IMAGE_KEYS = ["introImage", "formImage", "thanksImage"] as const;
export type ContactPageImageKey = (typeof CONTACT_PAGE_IMAGE_KEYS)[number];
export const CONTACT_PAGE_DEFAULT_IMAGES: Record<ContactPageImageKey, string> = {
  introImage: "/assets/homepage/capabilities-partnerships.jpg",
  formImage: "/assets/homepage/wheel-growing.jpg",
  thanksImage: "/assets/homepage/cta-flowers-field.jpg",
};

export type ContactPageSettings = Record<ContactPageTextKey, LocalizedString> &
  Record<ContactPageImageKey, string> & {
    filters: ContactPageFilter[];
    updatedAt: string;
  };

const LOCALES: CmsLocale[] = ["en", "pt-BR", "es", "zh-CN"];
export const CONTACT_PAGE_MAX_FILTERS = 20;
const MAX = 2000;
const SLUG = /^[a-z0-9][a-z0-9-]{0,39}$/;

function normalizeLocalized(value: unknown, defaults: LocalizedString): LocalizedString {
  const source = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const out = {} as LocalizedString;
  for (const locale of LOCALES) {
    const raw = source[locale];
    out[locale] = typeof raw === "string" && raw.trim() ? raw.slice(0, MAX) : defaults[locale];
  }
  return out;
}

function normalizeFilters(value: unknown): ContactPageFilter[] {
  if (!Array.isArray(value)) return CONTACT_PAGE_DEFAULT_FILTERS;
  const seen = new Set<string>();
  const out: ContactPageFilter[] = [];
  for (const item of value.slice(0, CONTACT_PAGE_MAX_FILTERS)) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const id = typeof r.id === "string" ? r.id.trim().toLowerCase() : "";
    if (!SLUG.test(id) || seen.has(id)) continue;
    seen.add(id);
    const fallback = CONTACT_PAGE_DEFAULT_FILTERS.find((f) => f.id === id)?.label;
    const label = normalizeLocalized(r.label, fallback ?? { en: "", "pt-BR": "", es: "", "zh-CN": "" });
    // Never leave a tab without a label.
    for (const l of LOCALES) if (!label[l]) label[l] = label.en || id;
    out.push({ id, label, enabled: r.enabled !== false });
  }
  return out;
}

/** Fills missing/blank values with the seeded defaults so the public page never changes by accident. */
export function normalizeContactPageSettings(input: unknown): ContactPageSettings {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out = {} as ContactPageSettings;
  for (const key of CONTACT_PAGE_TEXT_KEYS) {
    out[key] = normalizeLocalized(raw[key], CONTACT_PAGE_DEFAULT_TEXT[key]);
  }
  for (const key of CONTACT_PAGE_IMAGE_KEYS) {
    out[key] =
      raw[key] === undefined
        ? CONTACT_PAGE_DEFAULT_IMAGES[key]
        : sanitizeSiteImageUrl(raw[key]) || CONTACT_PAGE_DEFAULT_IMAGES[key];
  }
  out.filters = normalizeFilters(raw.filters);
  out.updatedAt = validUpdatedAt(raw.updatedAt);
  return out;
}

let cache: ContactPageSettings | null = null;

export function getContactPageSettings(): ContactPageSettings {
  if (!cache) cache = normalizeContactPageSettings({});
  return cache;
}

export function replaceContactPageSettingsCache(settings: ContactPageSettings) {
  cache = normalizeContactPageSettings(settings);
}

export function saveContactPageSettings(settings: ContactPageSettings): ContactPageSettings {
  const updated = { ...normalizeContactPageSettings(settings), updatedAt: new Date().toISOString() };
  cache = updated;
  return updated;
}

function validUpdatedAt(value: unknown): string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value))
    ? value.slice(0, 40)
    : new Date().toISOString();
}
