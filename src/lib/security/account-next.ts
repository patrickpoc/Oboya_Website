import { defaultLocale, locales, type Locale } from "@/i18n/routing";

const SECTIONS = ["account", "checkout", "shop"] as const;
const MAX_LENGTH = 512;

export function isLocale(v: string | null | undefined): v is Locale {
  return !!v && (locales as readonly string[]).includes(v);
}

/**
 * Same-origin, locale-aware allow-list for post-login redirects. Returns a relative path
 * under /{locale}/(account|checkout|shop); anything else falls back to /{locale}/account.
 * A path without a locale prefix gets `locale` prepended.
 */
export function safeAccountNext(next: string | null | undefined, locale: string = defaultLocale): string {
  const loc: Locale = isLocale(locale) ? locale : defaultLocale;
  const fallback = `/${loc}/account`;
  if (!next) return fallback;
  const value = next.trim();
  if (value.length > MAX_LENGTH || !value.startsWith("/")) return fallback;
  if (value.startsWith("//") || /[\\@\u0000-\u001f\u007f]/.test(value) || value.includes("://")) return fallback;
  if (/%(2f|5c|40|2e|0[0-9a-f]|1[0-9a-f]|7f)/i.test(value)) return fallback;
  const pathOnly = value.split(/[?#]/)[0];
  if (pathOnly.split("/").some((s) => s === "." || s === "..")) return fallback;

  const segments = pathOnly.split("/").filter(Boolean);
  const prefixed = isLocale(segments[0]);
  const section = prefixed ? segments[1] : segments[0];
  if (!section || !(SECTIONS as readonly string[]).includes(section)) return fallback;
  // Never bounce back to the login screen.
  const rest = prefixed ? segments.slice(2) : segments.slice(1);
  if (section === "account" && rest[0] === "login") return fallback;
  return prefixed ? value : `/${loc}${value}`;
}
