import type { MetadataRoute } from "next";
import { routing } from "@/i18n/routing";
import { getAllPageSlugs } from "@/constants/pages";
import { listPublicOpenings } from "@/lib/cms/server/careers-public.server";
import { isExternalPost } from "@/lib/cms/news-external";
import { isNewsPost } from "@/lib/cms/repositories/blog-categories-repository";
import { readBlogCategories, readBlogPosts, readCaseStudies, readProducts } from "@/lib/cms/readers";

const baseUrl = "https://www.oboya-horticulture.com";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const homeEntries = routing.locales.map((locale) => ({
    url: `${baseUrl}/${locale}`,
    lastModified: new Date(),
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
      lastModified: new Date(),
      changeFrequency: "monthly" as const,
      priority: path === "solutions" ? 0.9 : 0.7,
    }))
  );

  const posts = await readBlogPosts();
  const blogCategories = await readBlogCategories();
  const blogEntries = routing.locales.flatMap((locale) => {
    const indexes = ["blog", "news"].map((section) => ({
      url: `${baseUrl}/${locale}/${section}`,
      lastModified: new Date(),
      changeFrequency: "weekly" as const,
      priority: 0.85,
    }));
    const articles = posts.filter((post) => !isExternalPost(post)).map((post) => ({
      url: `${baseUrl}/${locale}/${isNewsPost(post, blogCategories) ? "news" : "blog"}/${post.slug}`,
      lastModified: post.updatedAt ? new Date(post.updatedAt) : new Date(),
      changeFrequency: "monthly" as const,
      priority: 0.75,
    }));
    return [...indexes, ...articles];
  });

  const studies = await readCaseStudies();
  const caseStudyEntries = routing.locales.flatMap((locale) => {
    const index = {
      url: `${baseUrl}/${locale}/case-studies`,
      lastModified: new Date(),
      changeFrequency: "monthly" as const,
      priority: 0.8,
    };
    const articles = studies.map((study) => ({
      url: `${baseUrl}/${locale}/case-studies/${study.slug}`,
      lastModified: study.updatedAt ? new Date(study.updatedAt) : new Date(),
      changeFrequency: "monthly" as const,
      priority: 0.7,
    }));
    return [index, ...articles];
  });

  const products = await readProducts({ source: "sitemap" });
  const productEntries = routing.locales.flatMap((locale) =>
    products.map((product) => ({
      url: `${baseUrl}/${locale}/shop/products/${product.sku || product.id}`,
      lastModified: new Date(),
      changeFrequency: "weekly" as const,
      priority: 0.8,
    }))
  );

  const shopIndexEntries = routing.locales.map((locale) => ({
    url: `${baseUrl}/${locale}/shop`,
    lastModified: new Date(),
    changeFrequency: "weekly" as const,
    priority: 0.9,
  }));

  const openings = await listPublicOpenings("en");
  const workEntries = routing.locales.flatMap((locale) => [
    {
      url: `${baseUrl}/${locale}/work`,
      lastModified: new Date(),
      changeFrequency: "weekly" as const,
      priority: 0.8,
    },
    ...openings.map((opening) => ({
      url: `${baseUrl}/${locale}/work/${opening.slug}`,
      lastModified: new Date(opening.updatedAt),
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
  ]);

  return [
    ...homeEntries,
    ...workEntries,
    ...shopIndexEntries,
    ...productEntries,
    ...blogEntries,
    ...caseStudyEntries,
    ...pageEntries,
  ];
}
