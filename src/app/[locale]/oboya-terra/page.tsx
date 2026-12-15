import { homeCrumbLabel } from "@/lib/seo/home-label";
import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildBreadcrumbListJsonLd } from "@/lib/seo/jsonld";
import { siteAlternates } from "@/lib/seo/alternates";
import { setRequestLocale } from "next-intl/server";
import { SiteLayout } from "@/components/layouts/SiteLayout";
import { OboyaTerraPageContent } from "@/components/oboya-terra/OboyaTerraPageContent";
import { readBlogCategories, readBlogPosts, readCaseStudies, readOboyaTerraSettings, readSolutionsPageSettings } from "@/lib/cms/readers";
import { RelatedContentSection } from "@/components/solutions/RelatedContentSection";
import { postMentionsTerra, resolveRelatedContent } from "@/lib/solutions/related-content";
import { toRelatedItems } from "@/lib/solutions/related-items";
import { localizeOboyaTerraPage, oboyaTerraShopHref } from "@/lib/cms/repositories/oboya-terra-repository";
import { pickLocalized } from "@/lib/cms/utils";
import { routing } from "@/i18n/routing";
import { siteConfig } from "@/constants/site";

type Props = { params: Promise<{ locale: string }> };

const PATH = "oboya-terra";

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const { metaTitle: title, metaDescription: description } = localizeOboyaTerraPage(
    await readOboyaTerraSettings(),
    locale
  );

  return {
    title,
    description,
    alternates: siteAlternates(locale, PATH),
    openGraph: { title: `${title} | ${siteConfig.name}`, description },
  };
}

export default async function OboyaTerraPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [settings, studies, posts, categories, solutions] = await Promise.all([
    readOboyaTerraSettings(),
    readCaseStudies(),
    readBlogPosts(),
    readBlogCategories(),
    readSolutionsPageSettings(),
  ]);
  const { caseStudies, insights } = resolveRelatedContent({
    caseStudyIds: settings.related.caseStudyIds,
    insightIds: settings.related.insightIds,
    match: postMentionsTerra,
    studies,
    posts,
  });
  // Card labels share the Solutions category page copy.
  const label = (key: "caseStudyTag" | "blogTag" | "newsTag" | "readArticle" | "readCaseStudy") =>
    pickLocalized(solutions.categoryPage.texts[key], locale);
  const relatedItems = toRelatedItems({
    caseStudies,
    insights,
    categories,
    locale,
    labels: {
      caseStudy: label("caseStudyTag"),
      blog: label("blogTag"),
      news: label("newsTag"),
      readArticle: label("readArticle"),
      readCaseStudy: label("readCaseStudy"),
    },
  });
  const terraTitle = localizeOboyaTerraPage(settings, locale).metaTitle;
  const blocks = settings.blocks.map((block) => ({
    id: block.id,
    title: pickLocalized(block.title, locale),
    description: pickLocalized(block.description, locale),
    image: block.image,
    href: oboyaTerraShopHref(block.shop),
  }));

  const crumbs = [
    { name: await homeCrumbLabel(locale), path: `/${locale}` },
    { name: terraTitle, path: `/${locale}/oboya-terra` },
  ];

  return (
    <SiteLayout breadcrumbs={crumbs}>
      <JsonLd
        data={buildBreadcrumbListJsonLd(crumbs)}
      />
      <OboyaTerraPageContent content={localizeOboyaTerraPage(settings, locale)} blocks={blocks} exploreHref={oboyaTerraShopHref(settings.exploreShop)}
        related={
          <RelatedContentSection
            title={pickLocalized(settings.related.title, locale)}
            className="bg-oboya-soft-white"
            cardClassName="bg-white"
            items={relatedItems}
          />
        }
      />
    </SiteLayout>
  );
}
