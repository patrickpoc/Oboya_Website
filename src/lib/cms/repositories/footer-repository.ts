import { siteConfig } from "@/constants/site";
import type { LocalizedString } from "@/lib/cms/types";
import { FOOTER_TEXT } from "./site-chrome-text";
import {
  blankLocalized,
  findInvalidLinks,
  isSocialNetwork,
  isValidEmail,
  localizedText,
  MAX_LIST,
  normalizeLinks,
  obj,
  optionalLocalized,
  plainText,
  sanitizeChromeHref,
  sanitizeChromeId,
  type ChromeLink,
  type SocialNetwork,
} from "./site-chrome-shared";

export type FooterLink = ChromeLink;
export type FooterColumn = { id: string; title: LocalizedString; enabled: boolean; links: FooterLink[] };
export type FooterSocial = { id: string; network: SocialNetwork; url: string; enabled: boolean };
export type FooterOffice = {
  id: string;
  name: LocalizedString;
  address: LocalizedString;
  phone: string;
  email: string;
  enabled: boolean;
};

export interface FooterSettings {
  /** Short text under the logo; blank = hidden. */
  tagline: LocalizedString;
  /** Blank = hidden. */
  email: string;
  /** Blank = hidden. Rendered as tel: by the site. */
  phone: string;
  offices: FooterOffice[];
  social: FooterSocial[];
  columns: FooterColumn[];
  legalLinks: FooterLink[];
  cookieSettings: { enabled: boolean; label: LocalizedString };
  adminLogin: { enabled: boolean; label: LocalizedString };
  /** Shown as "(c) {year} {companyName}. {rights}". */
  companyName: string;
  rights: LocalizedString;
  updatedAt: string;
}

const MAX_COLUMNS = 8;
const MAX_OFFICES = 12;
const TEL = /^\+?[0-9 ()\-.]{5,30}$/;

const link = (id: string, label: LocalizedString, href: string): FooterLink => ({
  id,
  label: { ...label },
  href,
  enabled: true,
});

const cloneColumn = (c: FooterColumn): FooterColumn => ({
  ...c,
  title: { ...c.title },
  links: c.links.map((l) => ({ ...l, label: { ...l.label } })),
});

/** Mirrors Footer.tsx + getFooterNavigation + siteConfig as hard-coded today. */
export function defaultFooterSettings(): FooterSettings {
  return {
    tagline: blankLocalized(),
    email: siteConfig.company.email,
    phone: "",
    offices: [],
    social: [
      { id: "social-linkedin", network: "linkedin", url: siteConfig.social.linkedin, enabled: true },
      { id: "social-instagram", network: "instagram", url: siteConfig.social.instagram, enabled: true },
    ],
    columns: [
      {
        id: "company",
        title: { ...FOOTER_TEXT.company },
        enabled: true,
        links: [
          link("company-about", FOOTER_TEXT.aboutUs, "/about"),
          link("company-case-studies", FOOTER_TEXT.caseStudies, "/case-studies"),
          link("company-work", FOOTER_TEXT.workWithUs, "/work"),
          link("company-contact", FOOTER_TEXT.contact, "/contact"),
        ],
      },
      {
        id: "resources",
        title: { ...FOOTER_TEXT.resources },
        enabled: true,
        links: [
          link("resources-blog", FOOTER_TEXT.blog, "/blog"),
          link("resources-faqs", FOOTER_TEXT.faqs, "/faqs"),
        ],
      },
      {
        id: "shop",
        title: { ...FOOTER_TEXT.shopSection },
        enabled: true,
        links: [
          link("shop-shop", FOOTER_TEXT.shop, "/shop"),
          link("shop-quotation", FOOTER_TEXT.askForQuotation, "/checkout"),
        ],
      },
    ],
    legalLinks: [
      link("legal-privacy", FOOTER_TEXT.privacy, "/privacy"),
      link("legal-terms", FOOTER_TEXT.terms, "/terms"),
    ],
    cookieSettings: { enabled: true, label: { ...FOOTER_TEXT.cookieSettings } },
    adminLogin: { enabled: false, label: { ...FOOTER_TEXT.adminLogin } },
    companyName: siteConfig.name,
    rights: { ...FOOTER_TEXT.rights },
    updatedAt: "",
  };
}

function phone(value: unknown): string {
  const v = plainText(value, 40);
  return TEL.test(v) ? v : "";
}

function email(value: unknown): string {
  const v = plainText(value, 254);
  return isValidEmail(v) ? v : "";
}

function list(value: unknown, max: number): unknown[] | null {
  return Array.isArray(value) ? value.slice(0, max) : null;
}

/** Tolerant: fills gaps with defaults, drops invalid entries; never throws. */
export function normalizeFooterSettings(input: unknown): FooterSettings {
  const raw = obj(input);
  const d = defaultFooterSettings();
  const toggle = (v: unknown, def: { enabled: boolean; label: LocalizedString }) => ({
    enabled: typeof obj(v).enabled === "boolean" ? (obj(v).enabled as boolean) : def.enabled,
    label: localizedText(obj(v).label, def.label),
  });

  const socialRaw = list(raw.social, MAX_LIST);
  const social: FooterSocial[] = socialRaw
    ? socialRaw.flatMap((item, i) => {
        const r = obj(item);
        const url = sanitizeChromeHref(r.url, { httpsOnly: true });
        if (!isSocialNetwork(r.network) || !url) return [];
        return [{ id: sanitizeChromeId(r.id, `social-${i + 1}`), network: r.network, url, enabled: r.enabled !== false }];
      })
    : d.social;

  const columnsRaw = list(raw.columns, MAX_COLUMNS);
  const columns: FooterColumn[] = columnsRaw
    ? columnsRaw.flatMap((item, i) => {
        const r = obj(item);
        const def = d.columns.find((c) => c.id === r.id);
        const id = sanitizeChromeId(r.id, `column-${i + 1}`);
        const en = plainText(obj(r.title).en, 80) || def?.title.en || "";
        if (!en) return [];
        return [
          {
            id,
            title: localizedText({ ...obj(r.title), en }, def?.title ?? { en, "pt-BR": en, es: en, "zh-CN": en }),
            enabled: r.enabled !== false,
            links: normalizeLinks(r.links, def?.links ?? [], `${id}-link`),
          },
        ];
      })
    : d.columns.map(cloneColumn);

  const officesRaw = list(raw.offices, MAX_OFFICES);
  const offices: FooterOffice[] = officesRaw
    ? officesRaw.flatMap((item, i) => {
        const r = obj(item);
        const name = optionalLocalized(r.name, 120);
        if (!name.en) return [];
        return [
          {
            id: sanitizeChromeId(r.id, `office-${i + 1}`),
            name,
            address: optionalLocalized(r.address, 300),
            phone: phone(r.phone),
            email: email(r.email),
            enabled: r.enabled !== false,
          },
        ];
      })
    : [];

  return {
    tagline: optionalLocalized(raw.tagline, 200),
    // Absent key = default; blank string = intentionally hidden.
    email: "email" in raw ? email(raw.email) : d.email,
    phone: phone(raw.phone),
    offices,
    social,
    columns,
    legalLinks: normalizeLinks(raw.legalLinks, d.legalLinks, "legal"),
    cookieSettings: toggle(raw.cookieSettings, d.cookieSettings),
    adminLogin: toggle(raw.adminLogin, d.adminLogin),
    companyName: plainText(raw.companyName, 80) || d.companyName,
    rights: localizedText(raw.rights, d.rights, 120),
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : "",
  };
}

/** Invalid values in a save payload (empty = ok): bad links, social URLs, emails, phones. */
export function findFooterInvalidLinks(input: unknown): string[] {
  const raw = obj(input);
  const bad = findInvalidLinks([
    { path: "legalLinks", value: raw.legalLinks },
    { path: "social", value: (Array.isArray(raw.social) ? raw.social : []).map((s) => ({ href: obj(s).url })), httpsOnly: true, noLabel: true },
  ]).map((p) => p.replace(/^social\.(\d+)\.href$/, "social.$1.url"));
  if (Array.isArray(raw.social)) {
    raw.social.forEach((s, i) => {
      if (!isSocialNetwork(obj(s).network)) bad.push(`social.${i}.network`);
    });
  }
  if (Array.isArray(raw.columns)) {
    raw.columns.forEach((c, i) => {
      if (!plainText(obj(obj(c).title).en, 80)) bad.push(`columns.${i}.title`);
      bad.push(...findInvalidLinks([{ path: `columns.${i}.links`, value: obj(c).links }]));
    });
  }
  if (typeof raw.email === "string" && raw.email.trim() && !isValidEmail(raw.email.trim())) bad.push("email");
  if (typeof raw.phone === "string" && raw.phone.trim() && !TEL.test(raw.phone.trim())) bad.push("phone");
  if (Array.isArray(raw.offices)) {
    raw.offices.forEach((o, i) => {
      const r = obj(o);
      if (!plainText(obj(r.name).en, 120)) bad.push(`offices.${i}.name`);
      if (typeof r.email === "string" && r.email.trim() && !isValidEmail(r.email.trim())) bad.push(`offices.${i}.email`);
      if (typeof r.phone === "string" && r.phone.trim() && !TEL.test(r.phone.trim())) bad.push(`offices.${i}.phone`);
    });
  }
  return bad;
}

let cache: FooterSettings | null = null;

export function getFooterSettings(): FooterSettings {
  if (!cache) cache = defaultFooterSettings();
  return cache;
}

export function replaceFooterSettingsCache(settings: FooterSettings) {
  cache = normalizeFooterSettings(settings);
}

export function saveFooterSettings(settings: FooterSettings): FooterSettings {
  const updated = { ...normalizeFooterSettings(settings), updatedAt: new Date().toISOString() };
  cache = updated;
  return updated;
}

const pick = (s: LocalizedString, locale: string) =>
  s[locale as keyof LocalizedString] || s.en;

/** Locale-resolved footer for rendering: disabled items removed, empty columns/offices dropped. */
export function localizeFooter(settings: FooterSettings, locale: string) {
  const links = (list: FooterLink[]) =>
    list.filter((l) => l.enabled).map((l) => ({ id: l.id, label: pick(l.label, locale), href: l.href }));
  return {
    tagline: pick(settings.tagline, locale),
    email: settings.email,
    phone: settings.phone,
    offices: settings.offices
      .filter((o) => o.enabled)
      .map((o) => ({
        id: o.id,
        name: pick(o.name, locale),
        address: pick(o.address, locale),
        phone: o.phone,
        email: o.email,
      })),
    social: settings.social.filter((s) => s.enabled).map((s) => ({ id: s.id, network: s.network, url: s.url })),
    columns: settings.columns
      .filter((c) => c.enabled)
      .map((c) => ({ id: c.id, title: pick(c.title, locale), links: links(c.links) }))
      .filter((c) => c.links.length > 0),
    legalLinks: links(settings.legalLinks),
    cookieSettings: settings.cookieSettings.enabled ? pick(settings.cookieSettings.label, locale) : null,
    adminLogin: settings.adminLogin.enabled ? pick(settings.adminLogin.label, locale) : null,
    companyName: settings.companyName,
    rights: pick(settings.rights, locale),
  };
}
