import { slugify } from "@/lib/cms/slugify";
import { revalidatePath } from "next/cache";
import { locales } from "@/i18n/routing";
import { DEFER_REVALIDATE_HEADER } from "@/lib/cms/revalidate-headers";

export { DEFER_REVALIDATE_HEADER } from "@/lib/cms/revalidate-headers";

/**
 * Safety ISR window (seconds) for public pages.
 * On-demand `revalidatePath` after CMS saves remains the primary invalidation.
 * This TTL is only a fallback if a write path forgets to bust cache.
 */
export const SITE_REVALIDATE_SECONDS = 86400;
function forEachLocale(run: (locale: string) => void) {
  for (const locale of locales) {
    run(locale);
  }
}

export function shouldDeferRevalidate(request: Request): boolean {
  return request.headers.get(DEFER_REVALIDATE_HEADER) === "1";
}

/**
 * Bust the root locale layout tree.
 * Prefer page-scoped helpers below — layout invalidation is expensive under
 * concurrent admin writes.
 */
export function revalidateSiteLayout() {
  revalidatePath("/", "layout");
}

export function revalidateHomePages() {
  forEachLocale((locale) => {
    revalidatePath(`/${locale}`);
  });
}

export function revalidateAboutPages() {
  forEachLocale((locale) => {
    revalidatePath(`/${locale}/about`);
  });
}

/** Map UI lives on About; keep /map redirect warm too. */
export function revalidateMapPages() {
  revalidateAboutPages();
  forEachLocale((locale) => {
    revalidatePath(`/${locale}/map`);
  });
}

export function revalidateCaseStudyPages(slug?: string) {
  forEachLocale((locale) => {
    revalidatePath(`/${locale}/case-studies`);
    if (slug) {
      for (const s of new Set([slug, slugify(slug)])) {
        if (s) revalidatePath(`/${locale}/case-studies/${s}`);
      }
    }
  });
}

export function revalidateBlogPages(slug?: string) {
  forEachLocale((locale) => {
    revalidatePath(`/${locale}/blog`);
    revalidatePath(`/${locale}/news`);
    if (slug) {
      revalidatePath(`/${locale}/blog/${slug}`);
    }
  });
}

/** Careers list + detail + apply pages for the given opening slugs, and the sitemap. */
export function revalidateCareersPages(slugs: string[]) {
  forEachLocale((locale) => {
    revalidatePath(`/${locale}/work`);
    for (const slug of slugs) {
      revalidatePath(`/${locale}/work/${slug}`);
      revalidatePath(`/${locale}/work/${slug}/apply`);
    }
  });
  revalidatePath("/sitemap.xml");
}

export function revalidateFaqPages() {
  forEachLocale((locale) => {
    revalidatePath(`/${locale}/faqs`);
  });
}

export function revalidateSolutionsPages() {
  forEachLocale((locale) => {
    revalidatePath(`/${locale}/solutions`);
  });
}

export function revalidateContactPages() {
  forEachLocale((locale) => {
    revalidatePath(`/${locale}/contact`);
  });
}

export function revalidateOboyaTerraPages() {
  forEachLocale((locale) => {
    revalidatePath(`/${locale}/oboya-terra`);
  });
}

export function revalidateInnovationPages() {
  forEachLocale((locale) => {
    revalidatePath(`/${locale}/innovation-with-purpose`);
  });
}

export function revalidateLegalPages(kind: "terms" | "privacy") {
  forEachLocale((locale) => {
    revalidatePath(`/${locale}/${kind}`);
  });
}

export function revalidateCaseStudiesPages() {
  forEachLocale((locale) => {
    revalidatePath(`/${locale}/case-studies`);
  });
}

export function revalidateBlogPage() {
  forEachLocale((locale) => {
    revalidatePath(`/${locale}/blog`);
  });
}

export function revalidateCareersPage() {
  forEachLocale((locale) => {
    revalidatePath(`/${locale}/work`);
    revalidatePath(`/${locale}/work`, "layout");
  });
}

export function revalidateNewsPages() {
  forEachLocale((locale) => {
    revalidatePath(`/${locale}/news`);
  });
}

// Shop/product freshness is tag-based: see cache-invalidation.server.ts.
