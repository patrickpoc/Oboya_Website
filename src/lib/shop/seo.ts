import { siteConfig } from "@/constants/site";
import { routing } from "@/i18n/routing";
import { pagePath } from "@/lib/shop/category-routes";

/** Canonical + hreflang (all locales and x-default) for a locale-less path. Pages use the /page/N path form; queries are never included. */
export function shopAlternates(locale: string, path: string, page = 1) {
  const full = pagePath(path, page);
  return {
    canonical: `/${locale}${full}`,
    languages: {
      ...Object.fromEntries(routing.locales.map((loc) => [loc, `/${loc}${full}`])),
      "x-default": `/${routing.defaultLocale}${full}`,
    },
  };
}


/** Absolute hreflang block (every locale + x-default) for a locale-less path, for sitemap entries. */
export function sitemapAlternates(path: string): { languages: Record<string, string> } {
  const suffix = path.replace(/^\/+/, "");
  const at = (loc: string): string => `${siteConfig.url}/${loc}${suffix ? `/${suffix}` : ""}`;
  return {
    languages: {
      ...Object.fromEntries(routing.locales.map((loc) => [loc, at(loc)])),
      "x-default": at(routing.defaultLocale),
    },
  };
}
