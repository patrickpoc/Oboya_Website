import type { Metadata } from "next";
import { routing } from "@/i18n/routing";

/** Self-referencing canonical + hreflang for every locale + x-default (default locale). */
export function siteAlternates(
  locale: string,
  path = "",
): NonNullable<Metadata["alternates"]> {
  const clean = path.replace(/^\/+|\/+$/g, "");
  const href = (loc: string) => (clean ? `/${loc}/${clean}` : `/${loc}`);
  return {
    canonical: href(locale),
    languages: {
      ...Object.fromEntries(routing.locales.map((loc) => [loc, href(loc)])),
      "x-default": href(routing.defaultLocale),
    },
  };
}
