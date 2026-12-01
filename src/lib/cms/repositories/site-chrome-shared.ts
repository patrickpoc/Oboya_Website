import type { CmsLocale, LocalizedString } from "@/lib/cms/types";

export const CHROME_LOCALES: CmsLocale[] = ["en", "pt-BR", "es", "zh-CN"];

export const MAX_LABEL = 80;
export const MAX_TEXT = 300;
export const MAX_HREF = 500;
export const MAX_LIST = 30;

/** Known social networks: id -> brand label + 24x24 icon path (filled). */
export const SOCIAL_NETWORKS = {
  linkedin: {
    label: "LinkedIn",
    path: "M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 1 1 0-4.125 2.062 2.062 0 0 1 0 4.125zM7.119 20.452H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z",
  },
  instagram: {
    label: "Instagram",
    path: "M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 1 0 0 12.324 6.162 6.162 0 0 0 0-12.324zM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm6.406-11.845a1.44 1.44 0 1 0 0 2.881 1.44 1.44 0 0 0 0-2.881z",
  },
  facebook: {
    label: "Facebook",
    path: "M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z",
  },
  youtube: {
    label: "YouTube",
    path: "M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z",
  },
  x: {
    label: "X",
    path: "M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z",
  },
  tiktok: {
    label: "TikTok",
    path: "M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z",
  },
} as const;

export type SocialNetwork = keyof typeof SOCIAL_NETWORKS;
export const SOCIAL_NETWORK_IDS = Object.keys(SOCIAL_NETWORKS) as SocialNetwork[];

export function isSocialNetwork(value: unknown): value is SocialNetwork {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(SOCIAL_NETWORKS, value);
}

export function obj(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** Plain text only: tags/angle brackets and control characters are removed. */
export function plainText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

/** Per-locale plain text; blank locales fall back to `fallback` (default text, or the en value for new items). */
export function localizedText(value: unknown, fallback: LocalizedString, max = MAX_LABEL): LocalizedString {
  const source = obj(value);
  const out = {} as LocalizedString;
  for (const locale of CHROME_LOCALES) {
    out[locale] = plainText(source[locale], max) || fallback[locale];
  }
  return out;
}

/** Optional text: blank stays blank (no fallback to defaults). */
export function optionalLocalized(value: unknown, max = MAX_TEXT): LocalizedString {
  const source = obj(value);
  const out = {} as LocalizedString;
  for (const locale of CHROME_LOCALES) out[locale] = plainText(source[locale], max);
  return out;
}

export const blankLocalized = (): LocalizedString => ({ en: "", "pt-BR": "", es: "", "zh-CN": "" });

const EMAIL = /^[^\s@<>"'\\]+@[^\s@<>"'\\]+\.[^\s@<>"'\\]+$/;
const TEL = /^\+?[0-9 ()\-.]{5,30}$/;

export function isValidEmail(value: string): boolean {
  return value.length <= 254 && EMAIL.test(value);
}

/** https URL with a host and no embedded credentials. */
function isPlainHttpsUrl(v: string): boolean {
  if (!/^https:\/\/[^/?#]+[^\s]*$/i.test(v)) return false;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && !u.username && !u.password && Boolean(u.hostname);
  } catch {
    return false;
  }
}

/** Internal path, https URL, mailto: or tel:. Returns the cleaned link or "" when invalid. */
export function sanitizeChromeHref(value: unknown, opts: { httpsOnly?: boolean } = {}): string {
  if (typeof value !== "string") return "";
  const v = value.trim();
  if (!v || v.length > MAX_HREF || /[\s\\<>"]/.test(v)) return "";
  if (opts.httpsOnly) return isPlainHttpsUrl(v) ? v : "";
  if (/^\/(?![/\\])/.test(v)) return v;
  if (isPlainHttpsUrl(v)) return v;
  if (/^mailto:/i.test(v)) {
    const addr = v.slice(7).split("?")[0];
    return isValidEmail(addr) ? v : "";
  }
  if (/^tel:/i.test(v)) return TEL.test(v.slice(4)) ? v : "";
  return "";
}

export function sanitizeChromeId(value: unknown, fallback: string): string {
  const v = typeof value === "string" ? value.trim().slice(0, 60) : "";
  return /^[a-zA-Z0-9_-]+$/.test(v) ? v : fallback;
}

export type ChromeLink = {
  id: string;
  label: LocalizedString;
  href: string;
  enabled: boolean;
};

/** Normalizes a link list. Absent list -> defaults; present list is kept as authored (invalid items dropped). */
export function normalizeLinks(value: unknown, defaults: ChromeLink[], keyPrefix: string): ChromeLink[] {
  if (!Array.isArray(value)) return defaults.map(cloneLink);
  const seen = new Set<string>();
  const out: ChromeLink[] = [];
  value.slice(0, MAX_LIST).forEach((item, i) => {
    const r = obj(item);
    const href = sanitizeChromeHref(r.href);
    const def = defaults.find((d) => d.id === r.id);
    const en = plainText(obj(r.label).en, MAX_LABEL) || def?.label.en || "";
    if (!href || !en) return;
    let id = sanitizeChromeId(r.id, `${keyPrefix}-${i + 1}`);
    while (seen.has(id)) id = `${id}-${i + 1}`;
    seen.add(id);
    const fallback = def?.label ?? { en, "pt-BR": en, es: en, "zh-CN": en };
    out.push({
      id,
      label: localizedText({ ...obj(r.label), en }, { ...fallback, en }),
      href,
      enabled: r.enabled !== false,
    });
  });
  return out;
}

export const cloneLink = (l: ChromeLink): ChromeLink => ({ ...l, label: { ...l.label } });

/** Paths (e.g. "menu.2.href") of links that would be dropped; used to reject saves with a 400. */
export function findInvalidLinks(
  lists: Array<{ path: string; value: unknown; httpsOnly?: boolean; noLabel?: boolean }>
): string[] {
  const bad: string[] = [];
  for (const { path, value, httpsOnly, noLabel } of lists) {
    if (!Array.isArray(value)) continue;
    value.forEach((item, i) => {
      if (!sanitizeChromeHref(obj(item).href, { httpsOnly })) bad.push(`${path}.${i}.href`);
      // An empty English label would be dropped silently on save.
      if (!noLabel && !plainText(obj(obj(item).label).en, MAX_LABEL)) bad.push(`${path}.${i}.label`);
    });
  }
  return bad;
}
