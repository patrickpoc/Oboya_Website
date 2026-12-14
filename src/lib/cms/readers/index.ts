/**
 * Unified CMS readers — public site should consume these instead of direct JSON imports.
 * Currently delegates to existing data sources with CMS layer on top where available.
 */

import { cache } from "react";
import { slugify } from "@/lib/cms/slugify";
import {
  normalizeFaqsPageSettings,
  type FaqsPageSettings,
} from "@/lib/cms/repositories/faqs-page-settings";
import { getShopCatalog, getProductById as getShopProductById } from "@/lib/shop/catalog";
import { readMapLocations } from "@/lib/map-locations.server";
import { getCmsProducts, getCmsProductById } from "@/lib/cms/repositories/product-repository";
import { readBlogPostsDurable } from "@/lib/cms/server/blog-posts.server";
import { readBlogAuthorsDurable } from "@/lib/cms/server/blog-authors.server";
import { resolveBlogPostAuthor } from "@/lib/cms/blog-author-resolve";
import { readBlogCategoriesDurable } from "@/lib/cms/server/blog-categories.server";
import { readLegalPageSettingsDurable } from "@/lib/cms/server/legal-pages.server";
import { localizeLegalPage, type LegalPageKind } from "@/lib/cms/repositories/legal-pages-repository";
import { readInnovationPageSettingsDurable } from "@/lib/cms/server/innovation-page.server";
import { localizeInnovationPage } from "@/lib/cms/repositories/innovation-page-repository";
import { readOboyaTerraSettingsDurable } from "@/lib/cms/server/oboya-terra.server";
import { readCaseStudiesPageSettingsDurable } from "@/lib/cms/server/case-studies-page.server";
import { readBlogPageSettingsDurable } from "@/lib/cms/server/blog-page.server";
import { readCareersPageSettingsDurable } from "@/lib/cms/server/careers-page.server";
import { readCareersOptionsDurable } from "@/lib/cms/server/careers-options.server";
import { readNewsPageSettingsDurable } from "@/lib/cms/server/news-page.server";
import { readHeaderSettingsDurable } from "@/lib/cms/server/header.server";
import { readFooterSettingsDurable } from "@/lib/cms/server/footer.server";
import { localizeHeader } from "@/lib/cms/repositories/header-repository";
import { localizeFooter } from "@/lib/cms/repositories/footer-repository";
import { readHomepageSettingsDurable } from "@/lib/cms/server/homepage.server";
import { readAboutPageSettingsDurable } from "@/lib/cms/server/about-page.server";
import { getAboutRenderOrder } from "@/lib/cms/repositories/about-page-repository";
import { readSolutionsPageSettingsDurable } from "@/lib/cms/server/solutions-page.server";
import { resolveFeaturedCaseStudies } from "@/lib/cms/solutions-featured";
import { readCaseStudiesDurable } from "@/lib/cms/server/case-studies.server";
import { readContactPageSettingsDurable } from "@/lib/cms/server/contact-page.server";
import { readContactTeamDurable } from "@/lib/cms/server/contact-team.server";
import type { ContactPerson } from "@/lib/cms/repositories/contact-team-repository";
import { readFaqsDurable } from "@/lib/cms/server/faqs.server";
import { hydrateShopCatalogDurable } from "@/lib/cms/server/marketplace-config.server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { siteConfig } from "@/constants/site";

export async function readMapDataForSite() {
  return readMapLocations();
}

export async function readShopCatalog() {
  await hydrateShopCatalogDurable();
  return getShopCatalog();
}

export async function readProducts(options?: { source?: string }) {
  await hydrateShopCatalogDurable();
  const { readProducts: readProductsFromStore } = await import(
    "@/lib/cms/server/products.server"
  );
  const live = (
    await readProductsFromStore({
      fields: "list",
      skipPurge: true,
      source: options?.source,
    })
  ).filter((product) => product.status === "published" && !product.deletedAt);
  // With Supabase an empty list is a valid result; the seed is a local-dev fallback only.
  if (isSupabaseConfigured() || live.length > 0) return live;
  const cmsProducts = getCmsProducts();
  if (cmsProducts.length > 0) {
    return cmsProducts.filter((p) => p.status === "published" && !p.deletedAt);
  }
  return getShopCatalog().products;
}

export async function readPublishedProductById(id: string) {
  const { readProductById: readProductByIdFromStore } = await import(
    "@/lib/cms/server/products.server"
  );
  const product = await readProductByIdFromStore(id, {
    asAdmin: false,
    source: "readPublishedProductById",
  });
  if (!product || product.status !== "published" || product.deletedAt) {
    return undefined;
  }
  return product;
}

/**
 * Resolve PDP param as id or sku (post id=sku migration + legacy bookmarks).
 * Memoized per render: generateMetadata and the page share one lookup.
 */
export const readPublishedProductByParam = cache(async (param: string) => {
  const { readProductById: readProductByIdFromStore } = await import(
    "@/lib/cms/server/products.server"
  );
  const product = await readProductByIdFromStore(param, {
    asAdmin: false,
    source: "readPublishedProductByParam",
  });
  if (!product || product.status !== "published" || product.deletedAt) {
    return undefined;
  }
  return product;
});

export function readProductById(id: string) {
  const cms = getCmsProductById(id);
  if (cms && cms.status === "published") return cms;
  return getShopProductById(id);
}

const readBlogPostsResolved = cache(async () => {
  const [posts, authors] = await Promise.all([readBlogPostsDurable(), readBlogAuthorsDurable()]);
  return posts.map((p) => ({ ...p, author: resolveBlogPostAuthor(p, authors) }));
});

export async function readBlogPosts() {
  const { sortBlogPostsForDisplay } = await import(
    "@/lib/cms/repositories/blog-repository"
  );
  return sortBlogPostsForDisplay(
    (await readBlogPostsResolved()).filter((p) => p.status === "published")
  );
}

export const readBlogPostBySlug = cache(async (slug: string) => {
  const post = (await readBlogPostsResolved()).find((p) => p.slug === slug);
  return post?.status === "published" ? post : undefined;
});

export async function readBlogCategories() {
  return readBlogCategoriesDurable();
}

export const readOboyaTerraSettings = cache(async () => readOboyaTerraSettingsDurable());
/** Public reader: tolerant (falls back to defaults seeded from messages). Returns plain strings for `locale`. */
export const readInnovationPage = cache(async (locale: string) =>
  localizeInnovationPage(await readInnovationPageSettingsDurable(), locale)
);
/** Public reader: tolerant (defaults = current static content). Props for LegalDocument in `locale`. */
export const readLegalPage = cache(async (kind: LegalPageKind, locale: string) =>
  localizeLegalPage(await readLegalPageSettingsDurable(kind), locale)
);
export const readCaseStudiesPageSettings = cache(async () => readCaseStudiesPageSettingsDurable());
export const readBlogPageSettings = cache(async () => readBlogPageSettingsDurable());
/** Careers (/work) static copy, list items, filter toggles and option labels. Tolerant: defaults equal current messages. */
export const readCareersPageSettings = cache(async () => readCareersPageSettingsDurable());
/** Careers managed option lists (country, department, employment type, experience level) + filter toggles. */
export const readCareersOptions = cache(async () => readCareersOptionsDurable());
export const readNewsPageSettings = cache(async () => readNewsPageSettingsDurable());

/** Site header, locale-resolved (tolerant read; defaults equal the previous hard-coded header). */
export const readSiteHeader = cache(async (locale: string) =>
  localizeHeader(await readHeaderSettingsDurable(), locale)
);
/** Site footer, locale-resolved (tolerant read; defaults equal the previous hard-coded footer). */
export const readSiteFooter = cache(async (locale: string) =>
  localizeFooter(await readFooterSettingsDurable(), locale)
);

export async function readHomepageSettings() {
  return readHomepageSettingsDurable();
}

export async function readAboutPageSettings() {
  return readAboutPageSettingsDurable();
}

/** About page settings plus the enabled, ordered page blocks to render (tolerant public read). */
export async function readAboutPage() {
  const settings = await readAboutPageSettingsDurable();
  return { settings, order: getAboutRenderOrder(settings) };
}

/** Public URL slug: stored slugs like "Elite Blu" resolve as "elite-blu". */
const withPublicSlug = <T extends { slug: string }>(c: T): T =>
  slugify(c.slug) === c.slug ? c : { ...c, slug: slugify(c.slug) || c.slug };

export async function readCaseStudies() {
  return (await readCaseStudiesDurable())
    .filter((c) => c.status === "published")
    .map(withPublicSlug);
}

/** Per Solutions filter id: published featured case studies, ordered (raw localized fields). */
export const readSolutionsPageSettings = cache(async () => readSolutionsPageSettingsDurable());

export async function readSolutionsFeaturedCaseStudies() {
  const [settings, studies] = await Promise.all([
    readSolutionsPageSettingsDurable(),
    readCaseStudiesDurable(),
  ]);
  return resolveFeaturedCaseStudies(settings, studies.map(withPublicSlug));
}

export const readCaseStudyBySlug = cache(async (slug: string) => {
  const decoded = safeDecode(slug);
  const wanted = slugify(decoded) || decoded;
  const found = (await readCaseStudiesDurable()).find(
    (c) => c.status === "published" && (slugify(c.slug) || c.slug) === wanted
  );
  return found && withPublicSlug(found);
});

export function safeDecode(v: string) {
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}

export function readSiteSettings() {
  return siteConfig;
}

const readFaqsDoc = cache(async () => readFaqsDurable());

/** Hero copy of the FAQs page (defaults equal the messages files). */
export async function readFaqsPage(): Promise<FaqsPageSettings> {
  return (await readFaqsDoc()).page ?? normalizeFaqsPageSettings(undefined);
}

export async function readFaqCategories() {
  return (await readFaqsDoc()).categories;
}

export async function readFaqs() {
  return (await readFaqsDoc()).faqs.filter((f) => f.status === "published");
}

/** Contact page static copy, images and team filters. Tolerant: defaults equal current messages. */
export const readContactPageSettings = cache(async () => readContactPageSettingsDurable());

/** Enabled contact-team people for the public Contact page (defaults when nothing stored). */
export async function readContactTeam(): Promise<ContactPerson[]> {
  return (await readContactTeamDurable()).filter((p) => p.enabled);
}
