import { setRequestLocale } from "next-intl/server";
import type { Metadata } from "next";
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
  };
}

export default async function BlogIndexPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);

  const posts = await readBlogPosts();
  const categories = await readBlogCategories();
  const settings = await readBlogPageSettings();

  return (
    <SiteLayout>
      <BlogPageContent posts={posts.filter((p) => !isNewsPost(p, categories))} categories={categories} locale={locale} settings={settings} />
    </SiteLayout>
  );
}
