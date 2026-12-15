import { homeCrumbLabel } from "@/lib/seo/home-label";
import { TITLE_CLASS } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildBreadcrumbListJsonLd } from "@/lib/seo/jsonld";
import { siteAlternates } from "@/lib/seo/alternates";
import { Suspense } from "react";
import { setRequestLocale } from "next-intl/server";
import { SiteLayout } from "@/components/layouts/SiteLayout";
import { CareersAbout } from "@/components/work-with-us/CareersAbout";
import { CareersHero } from "@/components/work-with-us/CareersHero";
import { OpeningsBoard, OpeningsList } from "@/components/work-with-us/OpeningsBoard";
import { Container } from "@/components/ui/container";
import { resolveCareersView } from "@/components/work-with-us/careers-view.server";
import { readCareersOptions, readCareersPageSettings } from "@/lib/cms/readers";
import { listPublicOpenings } from "@/lib/cms/server/careers-public.server";

export const revalidate = 3600;

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const { text } = resolveCareersView(await readCareersPageSettings(), locale);
  const title = text.metaListTitle;
  const description = text.metaListDescription;
  return {
    title,
    description,
    alternates: siteAlternates(locale, "work"),
    openGraph: { title, description, url: `/${locale}/work`, type: "website" },
  };
}

export default async function WorkPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [openings, settings] = await Promise.all([listPublicOpenings(locale), readCareersPageSettings()]);
  const c = resolveCareersView(settings, locale, await readCareersOptions());

  const crumbs = [
    { name: await homeCrumbLabel(locale), path: `/${locale}` },
    { name: c.text.metaListTitle, path: `/${locale}/work` },
  ];

  return (
    <SiteLayout navbarSolidTone="dark" breadcrumbs={crumbs} breadcrumbVariant="dark">
      <JsonLd
        data={buildBreadcrumbListJsonLd(crumbs)}
      />
      <CareersHero c={c} />
      <CareersAbout c={c} />
      <section className="relative z-10 -mt-12 pb-20 md:pb-28 lg:-mt-40" aria-labelledby="openings-title">
        <Container size="wide">
          <div className="bg-white p-5 shadow-[var(--shadow-card)] sm:p-8 lg:p-10">
            <h2 id="openings-title" className={cn(TITLE_CLASS, "mb-6 text-oboya-blue-dark")}>
              {c.text.boardTitle}
            </h2>
            <Suspense fallback={<OpeningsList openings={openings} c={c} />}>
              <OpeningsBoard openings={openings} c={c} />
            </Suspense>
          </div>
        </Container>
      </section>
    </SiteLayout>
  );
}
