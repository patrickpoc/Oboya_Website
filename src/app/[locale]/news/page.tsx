import { homeCrumbLabel } from "@/lib/seo/home-label";
import { setRequestLocale } from "next-intl/server";
import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildBreadcrumbListJsonLd, buildItemListJsonLd } from "@/lib/seo/jsonld";
import { siteAlternates } from "@/lib/seo/alternates";
import { SiteLayout } from "@/components/layouts/SiteLayout";
import { NewsPageContent } from "@/components/news/NewsPageContent";
import {
  readBlogCategories,
  readBlogPosts,
  readNewsPageSettings,
} from "@/lib/cms/readers";
import { isNewsPost } from "@/lib/cms/repositories/blog-categories-repository";
import { pickLocalized } from "@/lib/cms/utils";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const settings = await readNewsPageSettings();

  return {
    title: pickLocalized(settings.metaTitle, locale),
    description:
      settings.metaDescription[locale as keyof typeof settings.metaDescription]?.trim() ||
      pickLocalized(settings.subtitle, locale),
    alternates: siteAlternates(locale, "news"),
  };
}

export default async function NewsIndexPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);

  const posts = await readBlogPosts();
  const categories = await readBlogCategories();
  const newsPosts = posts.filter((p) => isNewsPost(p, categories));
  const settings = await readNewsPageSettings();

  const crumbs = [
    { name: await homeCrumbLabel(locale), path: `/${locale}` },
    { name: pickLocalized(settings.metaTitle, locale), path: `/${locale}/news` },
  ];

  return (
    <SiteLayout breadcrumbs={crumbs}>
      <JsonLd
        data={[
          buildBreadcrumbListJsonLd(crumbs),
          buildItemListJsonLd(
            newsPosts.map((it) => ({
              name: pickLocalized(it.title, locale),
              path: `/${locale}/news/${it.slug}`,
            })),
          ),
        ]}
      />
      <NewsPageContent
        posts={newsPosts}
        categories={categories}
        settings={settings}
        locale={locale}
      />
    </SiteLayout>
  );
}
