import { homeCrumbLabel } from "@/lib/seo/home-label";
import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildBreadcrumbListJsonLd, buildItemListJsonLd } from "@/lib/seo/jsonld";
import { siteAlternates } from "@/lib/seo/alternates";
import { setRequestLocale } from "next-intl/server";
import { SiteLayout } from "@/components/layouts/SiteLayout";
import { CaseStudiesPageContent } from "@/components/case-studies/CaseStudiesPageContent";
import { pickLocalized } from "@/lib/cms/utils";
import { readCaseStudies, readCaseStudiesPageSettings } from "@/lib/cms/readers";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const s = await readCaseStudiesPageSettings();

  return {
    title: pickLocalized(s.metaTitle, locale),
    description: pickLocalized(s.metaDescription, locale),
    alternates: siteAlternates(locale, "case-studies"),
  };
}

export default async function CaseStudiesIndexPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const studies = await readCaseStudies();
  const s = await readCaseStudiesPageSettings();

  const crumbs = [
    { name: await homeCrumbLabel(locale), path: `/${locale}` },
    { name: pickLocalized(s.metaTitle, locale), path: `/${locale}/case-studies` },
  ];

  return (
    <SiteLayout breadcrumbs={crumbs}>
      <JsonLd
        data={[
          buildBreadcrumbListJsonLd(crumbs),
          buildItemListJsonLd(
            studies.map((it) => ({
              name: pickLocalized(it.title, locale),
              path: `/${locale}/case-studies/${it.slug}`,
            })),
          ),
        ]}
      />
      <CaseStudiesPageContent studies={studies} locale={locale} />
    </SiteLayout>
  );
}
