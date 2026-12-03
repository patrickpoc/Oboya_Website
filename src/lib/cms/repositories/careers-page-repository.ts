import { sanitizeSiteImageUrl } from "@/lib/cms/media-url";
import type { CmsLocale, LocalizedString } from "@/lib/cms/types";
import {
  CAREERS_PAGE_DEFAULT_LISTS,
  CAREERS_PAGE_DEFAULT_OPTION_LABELS,
  CAREERS_PAGE_DEFAULT_TEXT,
  CAREERS_PAGE_TEXT_KEYS,
} from "@/lib/cms/repositories/careers-page-defaults";

export { CAREERS_PAGE_DEFAULT_TEXT, CAREERS_PAGE_TEXT_KEYS };

export type CareersPageTextKey = (typeof CAREERS_PAGE_TEXT_KEYS)[number];

export const CAREERS_PAGE_LIST_KEYS = ["benefits", "processSteps", "thanksSteps"] as const;
export type CareersPageListKey = (typeof CAREERS_PAGE_LIST_KEYS)[number];
export type CareersPageListItem = { id: string; title: LocalizedString; description: LocalizedString };

/** Filters shown above the openings list. Options stay derived from the openings (or fixed DB enums). */
export const CAREERS_FILTER_KEYS = [
  "country",
  "city",
  "department",
  "employmentType",
  "seniority",
  "salary",
] as const;
export type CareersFilterKey = (typeof CAREERS_FILTER_KEYS)[number];

/** Ids are fixed (they mirror DB CHECK constraints / code); only the labels are editable. */
export const CAREERS_OPTION_GROUPS = Object.keys(
  CAREERS_PAGE_DEFAULT_OPTION_LABELS
) as Array<keyof typeof CAREERS_PAGE_DEFAULT_OPTION_LABELS>;
export type CareersOptionGroup = (typeof CAREERS_OPTION_GROUPS)[number];
export { CAREERS_PAGE_DEFAULT_OPTION_LABELS };

export type CareersPageSettings = Record<CareersPageTextKey, LocalizedString> &
  Record<CareersPageListKey, CareersPageListItem[]> & {
    photoUrl: string;
    filtersEnabled: Record<CareersFilterKey, boolean>;
    optionLabels: Record<CareersOptionGroup, Record<string, LocalizedString>>;
    updatedAt: string;
  };

const LOCALES: CmsLocale[] = ["en", "pt-BR", "es", "zh-CN"];
export const CAREERS_PAGE_DEFAULT_PHOTO = "/assets/work/team.jpg";
export const CAREERS_PAGE_MAX_LIST_ITEMS = 12;
const MAX = 2000;

function normalizeLocalized(value: unknown, defaults: LocalizedString): LocalizedString {
  const source = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const out = {} as LocalizedString;
  for (const locale of LOCALES) {
    const raw = source[locale];
    out[locale] = typeof raw === "string" && raw.trim() ? raw.slice(0, MAX) : defaults[locale];
  }
  return out;
}

function normalizeList(value: unknown, defaults: CareersPageListItem[]): CareersPageListItem[] {
  if (!Array.isArray(value)) return defaults;
  const seen = new Set<string>();
  const blank: LocalizedString = { en: "", "pt-BR": "", es: "", "zh-CN": "" };
  const out: CareersPageListItem[] = [];
  for (const item of value.slice(0, CAREERS_PAGE_MAX_LIST_ITEMS)) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    let id = typeof r.id === "string" && r.id.trim() ? r.id.trim().slice(0, 64) : `i${out.length + 1}`;
    while (seen.has(id)) id = `${id}-x`;
    seen.add(id);
    const title = normalizeLocalized(r.title, blank);
    const description = normalizeLocalized(r.description, blank);
    if (LOCALES.every((l) => !title[l] && !description[l])) continue;
    out.push({ id, title, description });
  }
  return out;
}

/** Fills missing/blank values with the seeded defaults so the public page never changes by accident. */
export function normalizeCareersPageSettings(input: unknown): CareersPageSettings {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out = {} as CareersPageSettings;
  for (const key of CAREERS_PAGE_TEXT_KEYS) {
    out[key] = normalizeLocalized(raw[key], CAREERS_PAGE_DEFAULT_TEXT[key]);
  }
  for (const key of CAREERS_PAGE_LIST_KEYS) {
    out[key] = normalizeList(raw[key], CAREERS_PAGE_DEFAULT_LISTS[key]);
  }
  out.photoUrl =
    raw.photoUrl === undefined ? CAREERS_PAGE_DEFAULT_PHOTO : sanitizeSiteImageUrl(raw.photoUrl) || CAREERS_PAGE_DEFAULT_PHOTO;
  const fe = (raw.filtersEnabled && typeof raw.filtersEnabled === "object" ? raw.filtersEnabled : {}) as Record<string, unknown>;
  out.filtersEnabled = {} as CareersPageSettings["filtersEnabled"];
  for (const key of CAREERS_FILTER_KEYS) out.filtersEnabled[key] = fe[key] !== false;
  const ol = (raw.optionLabels && typeof raw.optionLabels === "object" ? raw.optionLabels : {}) as Record<string, unknown>;
  out.optionLabels = {} as CareersPageSettings["optionLabels"];
  for (const group of CAREERS_OPTION_GROUPS) {
    const src = (ol[group] && typeof ol[group] === "object" ? ol[group] : {}) as Record<string, unknown>;
    const defaults = CAREERS_PAGE_DEFAULT_OPTION_LABELS[group] as Record<string, LocalizedString>;
    out.optionLabels[group] = {};
    for (const id of Object.keys(defaults)) out.optionLabels[group][id] = normalizeLocalized(src[id], defaults[id]);
  }
  out.updatedAt = validUpdatedAt(raw.updatedAt);
  return out;
}

let cache: CareersPageSettings | null = null;

export function getCareersPageSettings(): CareersPageSettings {
  if (!cache) cache = normalizeCareersPageSettings({});
  return cache;
}

export function replaceCareersPageSettingsCache(settings: CareersPageSettings) {
  cache = normalizeCareersPageSettings(settings);
}

export function saveCareersPageSettings(settings: CareersPageSettings): CareersPageSettings {
  const updated = { ...normalizeCareersPageSettings(settings), updatedAt: new Date().toISOString() };
  cache = updated;
  return updated;
}

function validUpdatedAt(value: unknown): string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value))
    ? value.slice(0, 40)
    : new Date().toISOString();
}
