import { notFound } from "next/navigation";
import { redirect } from "@/i18n/navigation";
import { isNewsPost } from "@/lib/cms/repositories/blog-categories-repository";

import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Metadata } from "next";
import { SiteLayout } from "@/components/layouts/SiteLayout";
import { BlogPostContent } from "@/components/blog/BlogPostContent";
import { readBlogCategories, readBlogPostBySlug, readBlogPosts } from "@/lib/cms/readers";
import { pickLocalized } from "@/lib/cms/utils";
import { isExternalPost } from "@/lib/cms/news-external";
import { routing } from "@/i18n/routing";

type Props = { params: Promise<{ locale: string; slug: string }> };

export async function generateStaticParams() {
  const posts = await readBlogPosts();
  return routing.locales.flatMap((locale) =>
    posts.filter((post) => !isExternalPost(post)).map((post) => ({ locale, slug: post.slug }))
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const post = await readBlogPostBySlug(slug);
  if (!post || isExternalPost(post)) return { title: "Not Found" };
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const seo = post.seo as Partial<typeof post.seo> | undefined;
  const loc = locale as "en";

  const news = isNewsPost(post, await readBlogCategories());
  return {
    title: str(seo?.title?.[loc]) || pickLocalized(post.title, locale),
    description:
      str(seo?.description?.[loc]) || pickLocalized(post.excerpt, locale),
    alternates: { canonical: `/${locale}/${news ? "news" : "blog"}/${slug}` },
  };
}

function formatBlogDate(isoDate: string | undefined, locale: string): string {
  if (!isoDate) return "";
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
  })
    .format(new Date(isoDate))
    .toUpperCase();
}

export default async function BlogPostPage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);

  const post = await readBlogPostBySlug(slug);
  if (!post || isExternalPost(post)) notFound();

  const t = await getTranslations("blog");
  const categories = await readBlogCategories();
  if (isNewsPost(post, categories)) redirect({ href: `/news/${slug}`, locale });
  const category = categories.find((c) => c.id === post.categoryId);
  const title = pickLocalized(post.title, locale);
  const excerpt = pickLocalized(post.excerpt, locale);
  const body = pickLocalized(post.body, locale);

  return (
    <SiteLayout>
      <BlogPostContent
        post={post}
        title={title}
        excerpt={excerpt}
        body={body}
        categoryLabel={category ? pickLocalized(category.name, locale) : t("articleLabel")}
        formattedDate={formatBlogDate(post.publishedAt, locale)}
        detailPlaceholder={t("detailPlaceholder")}
        backLabel={t("backToBlog")}
      />
    </SiteLayout>
  );
}
