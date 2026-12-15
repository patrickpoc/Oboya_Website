import type { MetadataRoute } from "next";
import { siteConfig } from "@/constants/site";
import { routing } from "@/i18n/routing";
import { getAllPageSlugs } from "@/constants/pages";
import { listPublicOpenings } from "@/lib/cms/server/careers-public.server";
import { isExternalPost } from "@/lib/cms/news-external";
import { isNewsPost } from "@/lib/cms/repositories/blog-categories-repository";
import { sitemapAlternates } from "@/lib/shop/seo";
import { categoryRoutePath, pagePath } from "@/lib/shop/category-routes";
import { readMarketplaceFilters } from "@/lib/cms/server/marketplace-config.server";
import { toPublicProduct } from "@/lib/cms/server/public-product";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import { listingTotalPages, paginateListing } from "@/lib/shop/catalog-server";
import {
  readBlogCategories,
  readBlogPosts,
  readCaseStudies,
  readProducts,
} from "@/lib/cms/readers";


const baseUrl = siteConfig.url;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const homeEntries = routing.locales.map((locale) => ({
    url: `${baseUrl}/${locale}`,
    alternates: sitemapAlternates(""),
    changeFrequency: "weekly" as const,
    priority: 1,
  }));

  const contentPaths = [
    "solutions",
    "innovation-with-purpose",
    "oboya-terra",
    ...getAllPageSlugs().map((slug) => slug.join("/")),
  ];
  const pageEntries = routing.locales.flatMap((locale) =>
    contentPaths.map((path) => ({
      url: `${baseUrl}/${locale}/${path}`,
      alternates: sitemapAlternates(path),
      changeFrequency: "monthly" as const,
      priority: path === "solutions" ? 0.9 : 0.7,
    })),
  );

  const posts = await readBlogPosts();
  const blogCategories = await readBlogCategories();
  const blogEntries = routing.locales.flatMap((locale) => {
    const indexes = ["blog", "news"].map((section) => ({
      url: `${baseUrl}/${locale}/${section}`,
      alternates: sitemapAlternates(section),
      changeFrequency: "weekly" as const,
      priority: 0.85,
    }));
    const articles = posts
      .filter((post) => !isExternalPost(post))
      .map((post) => {
        const path = `${isNewsPost(post, blogCategories) ? "news" : "blog"}/${post.slug}`;
        return {
          url: `${baseUrl}/${locale}/${path}`,
          alternates: sitemapAlternates(path),
          ...(post.updatedAt ? { lastModified: new Date(post.updatedAt) } : {}),
          changeFrequency: "monthly" as const,
          priority: 0.75,
        };
      });
    return [...indexes, ...articles];
  });

  const studies = await readCaseStudies();
  const caseStudyEntries = routing.locales.flatMap((locale) => {
    const index = {
      url: `${baseUrl}/${locale}/case-studies`,
      alternates: sitemapAlternates("case-studies"),
      changeFrequency: "monthly" as const,
      priority: 0.8,
    };
    const articles = studies.map((study) => ({
      url: `${baseUrl}/${locale}/case-studies/${study.slug}`,
      alternates: sitemapAlternates(`case-studies/${study.slug}`),
      ...(study.updatedAt ? { lastModified: new Date(study.updatedAt) } : {}),
      changeFrequency: "monthly" as const,
      priority: 0.7,
    }));
    return [index, ...articles];
  });

  const products = await readProducts({ source: "sitemap" });
  const publicProducts = (products as CmsProduct[]).map(
    toPublicProduct,
  ) as CmsProduct[];
  const productEntries = routing.locales.flatMap((locale) =>
    products.map((product) => ({
      url: `${baseUrl}/${locale}/shop/products/${product.sku || product.id}`,
      alternates: sitemapAlternates(
        `shop/products/${product.sku || product.id}`,
      ),
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
  );

  const shopIndexEntries = routing.locales.map((locale) => ({
    url: `${baseUrl}/${locale}/shop`,
    alternates: sitemapAlternates("shop"),
    changeFrequency: "weekly" as const,
    priority: 0.9,
  }));

  // Only categories/subcategories that list at least one published product.
  const { categories } = await readMarketplaceFilters();
  const hasProducts = (categoryId: string, subcategoryId?: string) =>
    paginateListing(publicProducts, { categoryId, subcategoryId, page: 1 })
      .total > 0;
  const categoryPaths = categories.flatMap((category) => [
    ...(hasProducts(category.id) ? [categoryRoutePath(category)] : []),
    ...category.subcategories
      .filter((sub) => hasProducts(category.id, sub.id))
      .map((sub) => categoryRoutePath(category, sub)),
  ]);
  const categoryEntries = categoryPaths.flatMap((path) =>
    routing.locales.map((locale) => ({
      url: `${baseUrl}/${locale}${path}`,
      changeFrequency: "weekly" as const,
      priority: 0.85,
      alternates: sitemapAlternates(path),
    })),
  );

  // Paginated listings (`/page/N`, N >= 2) are self-canonical, so they are indexable.
  const pagedBases = [
    { base: "/shop", pages: listingTotalPages(publicProducts) },
    ...categories.flatMap((category) => [
      { base: categoryRoutePath(category), pages: listingTotalPages(publicProducts, { categoryId: category.id }) },
      ...category.subcategories.map((sub) => ({
        base: categoryRoutePath(category, sub),
        pages: listingTotalPages(publicProducts, { categoryId: category.id, subcategoryId: sub.id }),
      })),
    ]),
  ];
  const pagedEntries = pagedBases.flatMap(({ base, pages }) =>
    Array.from({ length: pages - 1 }, (_, i) => pagePath(base, i + 2)).flatMap((path) =>
      routing.locales.map((locale) => ({
        url: `${baseUrl}/${locale}${path}`,
        changeFrequency: "weekly" as const,
        priority: 0.6,
        alternates: sitemapAlternates(path),
      })),
    ),
  );

  const openings = await listPublicOpenings("en");
  const workEntries = routing.locales.flatMap((locale) => [
    {
      url: `${baseUrl}/${locale}/work`,
      alternates: sitemapAlternates("work"),
      changeFrequency: "weekly" as const,
      priority: 0.8,
    },
    ...openings.map((opening) => ({
      url: `${baseUrl}/${locale}/work/${opening.slug}`,
      alternates: sitemapAlternates(`work/${opening.slug}`),
      lastModified: new Date(opening.updatedAt),
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
  ]);

  return [
    ...homeEntries,
    ...workEntries,
    ...shopIndexEntries,
    ...categoryEntries,
    ...pagedEntries,
    ...productEntries,
    ...blogEntries,
    ...caseStudyEntries,
    ...pageEntries,
  ];
}
