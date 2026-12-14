import { homeCrumbLabel } from "@/lib/seo/home-label";
import { setRequestLocale } from "next-intl/server";
import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildBreadcrumbListJsonLd, buildItemListJsonLd } from "@/lib/seo/jsonld";
import { siteAlternates } from "@/lib/seo/alternates";
import { SiteLayout } from "@/components/layouts/SiteLayout";
import { BlogPageContent } from "@/components/blog/BlogPageContent";
import { isNewsPost } from "@/lib/cms/repositories/blog-categories-repository";
import { pickLocalized } from "@/lib/cms/utils";
import { readBlogCategories, readBlogPageSettings, readBlogPosts } from "@/lib/cms/readers";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const s = await readBlogPageSettings();

  return {
    title: pickLocalized(s.metaTitle, locale),
    description: pickLocalized(s.metaDescription, locale),
    alternates: siteAlternates(locale, "blog"),
  };
}

export default async function BlogIndexPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);

  const posts = await readBlogPosts();
  const categories = await readBlogCategories();
  const settings = await readBlogPageSettings();

  const crumbs = [
    { name: await homeCrumbLabel(locale), path: `/${locale}` },
    { name: pickLocalized(settings.metaTitle, locale), path: `/${locale}/blog` },
  ];

  return (
    <SiteLayout breadcrumbs={crumbs}>
      <JsonLd
        data={[
          buildBreadcrumbListJsonLd(crumbs),
          buildItemListJsonLd(
            (posts.filter((p) => !isNewsPost(p, categories))).map((it) => ({
              name: pickLocalized(it.title, locale),
              path: `/${locale}/blog/${it.slug}`,
            })),
          ),
        ]}
      />
      <BlogPageContent posts={posts.filter((p) => !isNewsPost(p, categories))} categories={categories} locale={locale} settings={settings} />
    </SiteLayout>
  );
}
