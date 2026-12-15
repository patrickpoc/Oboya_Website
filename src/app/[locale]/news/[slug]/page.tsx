import { homeCrumbLabel } from "@/lib/seo/home-label";
import { BODY_CLASS, TITLE_CLASS } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import { notFound } from "next/navigation";
import { redirect } from "@/i18n/navigation";
import { isNewsPost } from "@/lib/cms/repositories/blog-categories-repository";

import Image from "next/image";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Metadata } from "next";
import { siteAlternates } from "@/lib/seo/alternates";
import { SiteLayout } from "@/components/layouts/SiteLayout";
import { Container } from "@/components/ui/container";
import { readBlogCategories, readBlogPostBySlug, readBlogPosts } from "@/lib/cms/readers";
import { pickLocalized } from "@/lib/cms/utils";
import { isExternalPost } from "@/lib/cms/news-external";
import { pickDescription } from "@/lib/seo/describe";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildArticleJsonLd, buildBreadcrumbListJsonLd } from "@/lib/seo/jsonld";
import { routing } from "@/i18n/routing";
import { sanitizeRichHtml } from "@/lib/cms/sanitize-rich-html.server";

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

  return {
    title: str(seo?.title?.[loc]) || pickLocalized(post.title, locale),
    description: pickDescription(
      str(seo?.description?.[loc]) || pickLocalized(post.excerpt, locale),
      str(seo?.title?.[loc]) || pickLocalized(post.title, locale),
      pickLocalized(post.excerpt, locale),
      pickLocalized(post.body, locale),
    ),
    alternates: siteAlternates(locale, `${isNewsPost(post, await readBlogCategories()) ? "news" : "blog"}/${slug}`),
  };
}

function formatNewsDate(isoDate: string | undefined, locale: string): string {
  if (!isoDate) return "";
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
  })
    .format(new Date(isoDate))
    .toUpperCase();
}

export default async function NewsArticlePage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);

  const post = await readBlogPostBySlug(slug);
  if (!post || isExternalPost(post)) notFound();

  const t = await getTranslations("newsPage");
  const categories = await readBlogCategories();
  if (!isNewsPost(post, categories)) redirect({ href: `/blog/${slug}`, locale });
  const category = categories.find((c) => c.id === post.categoryId);
  const title = pickLocalized(post.title, locale);
  const excerpt = pickLocalized(post.excerpt, locale);
  const body = sanitizeRichHtml(pickLocalized(post.body, locale));

  const crumbs = [
    { name: await homeCrumbLabel(locale), path: `/${locale}` },
    { name: t("title"), path: `/${locale}/news` },
    { name: title, path: `/${locale}/news/${slug}` },
  ];

  return (
    <SiteLayout breadcrumbs={crumbs}>
      <JsonLd
        data={[
          buildBreadcrumbListJsonLd(crumbs),
          buildArticleJsonLd({
            type: "NewsArticle",
            headline: title,
            description: pickDescription(excerpt, title, excerpt, body),
            path: `/${locale}/news/${slug}`,
            image: post.featuredImage,
            datePublished: post.publishedAt,
            dateModified: post.updatedAt,
            locale,
          }),
        ]}
      />
      <section className="bg-oboya-blue-dark text-white">
        <Container className="py-12 md:py-16 lg:py-20">
          <p className="text-xs font-semibold tracking-[0.14em] text-oboya-blue uppercase">
            {category ? pickLocalized(category.name, locale) : t("articleLabel")}
          </p>
          <h1 className={cn(TITLE_CLASS, "mt-4 max-w-4xl text-balance")}>
            {title}
          </h1>
          <p className="mt-6 text-sm text-white/70">
            {formatNewsDate(post.publishedAt, locale)}
            {post.author ? ` · ${post.author}` : ""}
          </p>
        </Container>
      </section>

      {post.featuredImage && (
        <div className="relative aspect-[21/9] w-full bg-oboya-blue-dark/10">
          <Image
            src={post.featuredImage}
            alt={title}
            fill
            className="object-cover"
            priority
            sizes="100vw"
          />
        </div>
      )}

      <section className="bg-oboya-soft-white py-12 md:py-16">
        <Container size="narrow">
          {excerpt && (
            <p className={`${BODY_CLASS} text-oboya-blue-dark`}>{excerpt}</p>
          )}
          {body ? (
            <div
              className={`${BODY_CLASS} rich-text-content mt-8 max-w-none text-oboya-blue-dark`}
              dangerouslySetInnerHTML={{ __html: body }}
            />
          ) : (
            <div className={`${BODY_CLASS} mt-8 space-y-4 text-oboya-blue-dark`}>
              <p>{t("detailPlaceholder")}</p>
            </div>
          )}
        </Container>
      </section>
    </SiteLayout>
  );
}
