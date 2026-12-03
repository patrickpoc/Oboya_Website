import type { BlogCategory } from "@/lib/cms/repositories/blog-categories-repository";
import type { CmsBlogPost } from "@/lib/cms/repositories/blog-repository";
import { sanitizeSiteImageUrl } from "@/lib/cms/media-url";
import type { CmsLocale, LocalizedString } from "@/lib/cms/types";

/** Pure rules for external-link (press coverage) items of the Newsroom. Safe on client and server. */

export const CMS_LOCALES: CmsLocale[] = ["en", "pt-BR", "es", "zh-CN"];
export const EXTERNAL_URL_MAX = 2048;

/** https only, no credentials, <= 2048 chars, no #hash. Returns the normalized href or null. */
export function normalizeExternalUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (!raw || raw.length > EXTERNAL_URL_MAX) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password || !url.hostname) return null;
    url.hash = "";
    return url.href;
  } catch {
    return null;
  }
}

export function isExternalPost(post: Pick<CmsBlogPost, "kind">): boolean {
  return post.kind === "external";
}

/** Link target for an external post, or null when it has none (such posts must not render). */
export function externalHref(post: Pick<CmsBlogPost, "kind" | "externalUrl">): string | null {
  return post.kind === "external" ? normalizeExternalUrl(post.externalUrl) : null;
}

/** en*, pt*, es*, zh* -> locale; anything else (or empty) -> null. Accepts "en_US" too. */
export function mapHtmlLangToLocale(lang: string | null | undefined): CmsLocale | null {
  const prefix = (lang ?? "").trim().toLowerCase().split(/[-_]/)[0];
  if (prefix === "en") return "en";
  if (prefix === "pt") return "pt-BR";
  if (prefix === "es") return "es";
  if (prefix === "zh") return "zh-CN";
  return null;
}

/** Locales whose text equals another locale's (case/space-insensitive): a likely untranslated copy. */
export function findIdenticalLocales(localized: Partial<LocalizedString>): CmsLocale[] {
  const norm = (l: CmsLocale) => (localized[l] ?? "").trim().replace(/\s+/g, " ").toLowerCase();
  return CMS_LOCALES.filter((l) => {
    const text = norm(l);
    return text !== "" && CMS_LOCALES.some((other) => other !== l && norm(other) === text);
  });
}

export type PostValidationError = {
  field: "kind" | "externalUrl" | "categoryId" | "featuredImage" | "title" | "excerpt" | "sourceName";
  locales?: CmsLocale[];
};
export type PostValidation = { ok: true } | { ok: false; errors: PostValidationError[] };

const filled = (text: string | undefined) => (text ?? "").trim() !== "";

/**
 * Save-time rules. Articles are unrestricted. External items always need a valid URL and a
 * news category; published/scheduled ones also need titles in all 4 locales, an all-or-nothing
 * summary and an outlet name. Drafts may stay incomplete.
 * (scripts/seed-newsroom-links.mjs keeps a copy of the structural checks.)
 */
export function validateBlogPostForSave(
  post: Pick<CmsBlogPost, "kind" | "externalUrl" | "categoryId" | "featuredImage" | "status" | "title" | "excerpt" | "sourceName">,
  categories: BlogCategory[]
): PostValidation {
  if (post.kind !== "external") return { ok: true };
  const errors: PostValidationError[] = [];
  if (!normalizeExternalUrl(post.externalUrl)) errors.push({ field: "externalUrl" });
  if (!categories.some((c) => c.id === post.categoryId && c.scope === "news")) errors.push({ field: "categoryId" });
  if (post.featuredImage && sanitizeSiteImageUrl(post.featuredImage) === "") errors.push({ field: "featuredImage" });
  if (post.status === "published" || post.status === "scheduled") {
    const missingTitle = CMS_LOCALES.filter((l) => !filled(post.title?.[l]));
    if (missingTitle.length) errors.push({ field: "title", locales: missingTitle });
    const someExcerpt = CMS_LOCALES.some((l) => filled(post.excerpt?.[l]));
    if (someExcerpt) {
      const missingExcerpt = CMS_LOCALES.filter((l) => !filled(post.excerpt?.[l]));
      if (missingExcerpt.length) errors.push({ field: "excerpt", locales: missingExcerpt });
    }
    if (!filled(post.sourceName)) errors.push({ field: "sourceName" });
  }
  return errors.length ? { ok: false, errors } : { ok: true };
}
