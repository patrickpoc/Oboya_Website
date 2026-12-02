import { setRequestLocale } from "next-intl/server";
import type { Metadata } from "next";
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
    alternates: {
      canonical: `/${locale}/news`,
    },
  };
}

export default async function NewsIndexPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);

  const posts = await readBlogPosts();
  const categories = await readBlogCategories();
  const newsPosts = posts.filter((p) => isNewsPost(p, categories));
  const settings = await readNewsPageSettings();

  return (
    <SiteLayout>
      <NewsPageContent
        posts={newsPosts}
        categories={categories}
        settings={settings}
        locale={locale}
      />
    </SiteLayout>
  );
}
