import { homeCrumbLabel } from "@/lib/seo/home-label";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SiteLayout } from "@/components/layouts/SiteLayout";
import { CaseStudyDetailPageContent } from "@/components/case-studies/CaseStudyDetailPageContent";
import { readCaseStudies, readCaseStudyBySlug, safeDecode } from "@/lib/cms/readers";
import { pickLocalized } from "@/lib/cms/utils";
import { permanentRedirect } from "next/navigation";
import { siteAlternates } from "@/lib/seo/alternates";
import { pickDescription } from "@/lib/seo/describe";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildArticleJsonLd, buildBreadcrumbListJsonLd } from "@/lib/seo/jsonld";
import { routing } from "@/i18n/routing";

type Props = { params: Promise<{ locale: string; slug: string }> };

export async function generateStaticParams() {
  const studies = await readCaseStudies();
  return routing.locales.flatMap((locale) =>
    studies.map((item) => ({ locale, slug: item.slug }))
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const study = await readCaseStudyBySlug(slug);
  const t = await getTranslations({ locale, namespace: "caseStudies" });
  if (!study) return { title: t("notFoundTitle"), robots: { index: false, follow: false } };

  const seoTitle = pickLocalized(study.seo.title, locale);
  const title = pickLocalized(study.title, locale);
  const seoDescription = pickLocalized(study.seo.description, locale);
  const excerpt = pickLocalized(study.excerpt, locale);

  return {
    title: seoTitle || title || t("metaTitle"),
    description:
      pickDescription(
        seoDescription || excerpt,
        title,
        excerpt,
        pickLocalized(study.challenge, locale),
        pickLocalized(study.solution, locale),
      ) || t("description"),
    alternates: siteAlternates(locale, `case-studies/${study.slug}`),
  };
}

export default async function CaseStudyDetailPage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);

  const study = await readCaseStudyBySlug(slug);
  if (!study) notFound();
  if (study.slug !== safeDecode(slug)) permanentRedirect(`/${locale}/case-studies/${encodeURIComponent(study.slug)}`);

  const title = pickLocalized(study.title, locale);
  const path = `/${locale}/case-studies/${study.slug}`;

  const crumbs = [
    { name: await homeCrumbLabel(locale), path: `/${locale}` },
    { name: (await getTranslations({ locale, namespace: "caseStudies" }))("metaTitle"), path: `/${locale}/case-studies` },
    { name: title, path },
  ];

  return (
    <SiteLayout navbarSolidTone="dark" breadcrumbs={crumbs} breadcrumbVariant="dark">
      <JsonLd
        data={[
          buildBreadcrumbListJsonLd(crumbs),
          buildArticleJsonLd({
            headline: title,
            description: pickDescription(
              pickLocalized(study.seo.description, locale) || pickLocalized(study.excerpt, locale),
              title,
              pickLocalized(study.excerpt, locale),
              pickLocalized(study.challenge, locale),
              pickLocalized(study.solution, locale),
            ),
            path,
            image: study.coverImage,
            dateModified: study.updatedAt,
            datePublished: (study as { publishedAt?: string }).publishedAt || study.createdAt,
            locale,
            about: study.client || undefined,
          }),
        ]}
      />
      <CaseStudyDetailPageContent study={study} locale={locale} />
    </SiteLayout>
  );
}
