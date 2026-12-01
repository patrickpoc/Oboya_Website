import type { CmsLocale } from "@/lib/cms/types";
import { getPrivacyDocument } from "@/content/privacy-policy";
import {
  TERMS_CONTACT,
  TERMS_HERO_BODY,
  TERMS_HERO_TITLE,
  TERMS_INTRO,
  TERMS_SECTIONS,
  TERMS_UPDATED,
} from "@/content/terms-of-use";

export type LegalPageKind = "terms" | "privacy";
export const LEGAL_PAGE_KINDS: LegalPageKind[] = ["terms", "privacy"];

/** One CMS document per legal page. */
export const LEGAL_DOC_IDS: Record<LegalPageKind, string> = {
  terms: "legal-terms",
  privacy: "legal-privacy",
};

export type LegalBlock =
  | { type: "p"; text: string }
  | { type: "h3"; text: string }
  | { type: "ul"; items: string[] }
  | { type: "letters"; items: string[] }
  | { type: "contact" };

export interface LegalSectionContent {
  /** Optional anchor (e.g. "recruitment" for /privacy#recruitment). */
  id?: string;
  title: string;
  blocks: LegalBlock[];
}

export interface LegalContactContent {
  company: string;
  headquarters: string;
  website: string;
  legalEntity: string;
  registeredAddress: string;
  registrationNumber: string;
  privacyEmail: string;
}

export interface LegalLocaleContent {
  heroTitle: string;
  heroBody: string;
  /** Free text date shown after "Last Updated:". */
  updated: string;
  intro: string[];
  sections: LegalSectionContent[];
  footerNote: string;
}

export interface LegalPageSettings {
  locales: Record<CmsLocale, LegalLocaleContent>;
  contact: LegalContactContent;
  updatedAt: string;
}

/** What the public page renders (props of LegalDocument). */
export interface LegalPageContent extends LegalLocaleContent {
  contact: LegalContactContent;
}

const LOCALES: CmsLocale[] = ["en", "pt-BR", "es", "zh-CN"];
export const LEGAL_LIMITS = { short: 500, text: 6000, sections: 100, blocks: 300, items: 100, intro: 30 };

const termsLocale = (): LegalLocaleContent => ({
  heroTitle: TERMS_HERO_TITLE,
  heroBody: TERMS_HERO_BODY,
  updated: TERMS_UPDATED,
  intro: TERMS_INTRO,
  sections: TERMS_SECTIONS,
  footerNote: TERMS_CONTACT.privacyNote,
});

const privacyLocale = (locale: CmsLocale): LegalLocaleContent => {
  const d = getPrivacyDocument(locale);
  return {
    heroTitle: d.heroTitle,
    heroBody: d.heroBody,
    updated: d.updated,
    intro: d.intro ?? [],
    sections: d.sections as LegalSectionContent[],
    footerNote: d.footerNote,
  };
};

function build(make: (l: CmsLocale) => LegalLocaleContent, contact: LegalContactContent): LegalPageSettings {
  return {
    locales: Object.fromEntries(LOCALES.map((l) => [l, make(l)])) as Record<CmsLocale, LegalLocaleContent>,
    contact,
    updatedAt: "",
  };
}

const contactOf = (c: Partial<LegalContactContent>): LegalContactContent => ({
  company: c.company ?? "",
  headquarters: c.headquarters ?? "",
  website: c.website ?? "",
  legalEntity: c.legalEntity ?? "",
  registeredAddress: c.registeredAddress ?? "",
  registrationNumber: c.registrationNumber ?? "",
  privacyEmail: c.privacyEmail ?? "",
});

export const DEFAULT_LEGAL_PAGE_SETTINGS: Record<LegalPageKind, LegalPageSettings> = {
  terms: build(termsLocale, contactOf(TERMS_CONTACT)),
  privacy: build(privacyLocale, contactOf(getPrivacyDocument("en").contact)),
};

const SECTION_ID = /^[a-z0-9-]{1,60}$/;
const EMAIL = /^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/;

function safeWebsite(v: unknown, fallback: string): string {
  if (typeof v !== "string") return fallback;
  if (!v.trim()) return "";
  try {
    const u = new URL(v.trim());
    return u.protocol === "https:" && !u.username && !u.password ? v.trim().slice(0, 500) : fallback;
  } catch {
    return fallback;
  }
}

function safeEmail(v: unknown, fallback: string): string {
  if (typeof v !== "string") return fallback;
  const e = v.trim();
  return !e ? "" : EMAIL.test(e) && e.length <= 254 ? e : fallback;
}

const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const str = (v: unknown, fallback: string, max: number) =>
  typeof v === "string" ? v.slice(0, max) : fallback;
const nonEmpty = (v: unknown, fallback: string, max: number) =>
  typeof v === "string" && v.trim() ? v.slice(0, max) : fallback;

function strings(v: unknown, maxItems: number): string[] {
  return (Array.isArray(v) ? v : [])
    .filter((x): x is string => typeof x === "string" && x.trim() !== "")
    .slice(0, maxItems)
    .map((x) => x.slice(0, LEGAL_LIMITS.text));
}

function normalizeBlock(raw: unknown): LegalBlock | null {
  const r = obj(raw);
  switch (r.type) {
    case "p":
    case "h3": {
      const text = str(r.text, "", LEGAL_LIMITS.text);
      return text.trim() ? { type: r.type, text } : null;
    }
    case "ul":
    case "letters": {
      const items = strings(r.items, LEGAL_LIMITS.items);
      return items.length ? { type: r.type, items } : null;
    }
    case "contact":
      return { type: "contact" };
    default:
      return null;
  }
}

function normalizeSections(value: unknown): LegalSectionContent[] {
  const out: LegalSectionContent[] = [];
  for (const raw of (Array.isArray(value) ? value : []).slice(0, LEGAL_LIMITS.sections)) {
    const r = obj(raw);
    const title = str(r.title, "", LEGAL_LIMITS.short).trim();
    if (!title) continue;
    const blocks = (Array.isArray(r.blocks) ? r.blocks : [])
      .slice(0, LEGAL_LIMITS.blocks)
      .map(normalizeBlock)
      .filter((b): b is LegalBlock => b !== null);
    const id = typeof r.id === "string" && SECTION_ID.test(r.id) ? r.id : undefined;
    out.push(id ? { id, title, blocks } : { title, blocks });
  }
  return out;
}

function normalizeLocale(raw: unknown, d: LegalLocaleContent): LegalLocaleContent {
  const r = obj(raw);
  const sections = normalizeSections(r.sections);
  return {
    heroTitle: nonEmpty(r.heroTitle, d.heroTitle, LEGAL_LIMITS.short),
    heroBody: nonEmpty(r.heroBody, d.heroBody, LEGAL_LIMITS.text),
    updated: nonEmpty(r.updated, d.updated, LEGAL_LIMITS.short),
    intro: Array.isArray(r.intro) ? strings(r.intro, LEGAL_LIMITS.intro) : d.intro,
    // A locale with no usable sections falls back to the defaults.
    sections: sections.length ? sections : d.sections,
    footerNote: str(r.footerNote, d.footerNote, LEGAL_LIMITS.text),
  };
}

export function normalizeLegalPageSettings(kind: LegalPageKind, raw: unknown): LegalPageSettings {
  const src = obj(raw);
  const d = DEFAULT_LEGAL_PAGE_SETTINGS[kind];
  const locales = obj(src.locales);
  const contact = obj(src.contact);
  const dc = d.contact;
  return {
    locales: Object.fromEntries(
      LOCALES.map((l) => [l, normalizeLocale(locales[l], d.locales[l])])
    ) as Record<CmsLocale, LegalLocaleContent>,
    contact: {
      company: nonEmpty(contact.company, dc.company, LEGAL_LIMITS.short),
      headquarters: str(contact.headquarters, dc.headquarters, LEGAL_LIMITS.short),
      website: safeWebsite(contact.website, dc.website),
      legalEntity: str(contact.legalEntity, dc.legalEntity, LEGAL_LIMITS.short),
      registeredAddress: str(contact.registeredAddress, dc.registeredAddress, LEGAL_LIMITS.short),
      registrationNumber: str(contact.registrationNumber, dc.registrationNumber, LEGAL_LIMITS.short),
      privacyEmail: safeEmail(contact.privacyEmail, dc.privacyEmail),
    },
    // Set server-side on save; never taken from the client.
    updatedAt: "",
  };
}

/** Plain content for one locale (unknown locales use English). */
export function localizeLegalPage(settings: LegalPageSettings, locale: string): LegalPageContent {
  const l: CmsLocale = (LOCALES as string[]).includes(locale) ? (locale as CmsLocale) : "en";
  return { ...settings.locales[l], contact: settings.contact };
}

const cache: Partial<Record<LegalPageKind, LegalPageSettings>> = {};

export function getLegalPageSettings(kind: LegalPageKind): LegalPageSettings {
  return (cache[kind] ??= normalizeLegalPageSettings(kind, undefined));
}

export function replaceLegalPageSettingsCache(kind: LegalPageKind, settings: LegalPageSettings) {
  cache[kind] = {
    ...normalizeLegalPageSettings(kind, settings),
    updatedAt: typeof settings.updatedAt === "string" ? settings.updatedAt : "",
  };
}

export function saveLegalPageSettings(kind: LegalPageKind, settings: LegalPageSettings): LegalPageSettings {
  const updated = { ...normalizeLegalPageSettings(kind, settings), updatedAt: new Date().toISOString() };
  cache[kind] = updated;
  return updated;
}
