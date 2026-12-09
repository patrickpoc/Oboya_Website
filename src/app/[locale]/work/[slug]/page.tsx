import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { SiteLayout } from "@/components/layouts/SiteLayout";
import { OpeningDetail } from "@/components/work-with-us/OpeningDetail";
import { resolveCareersView } from "@/components/work-with-us/careers-view.server";
import { readCareersOptions, readCareersPageSettings } from "@/lib/cms/readers";
import { routing } from "@/i18n/routing";
import { getPublicOpeningBySlug, listPublicOpenings } from "@/lib/cms/server/careers-public.server";

export const revalidate = 3600;

type Props = { params: Promise<{ locale: string; slug: string }> };

export async function generateStaticParams() {
  const openings = await listPublicOpenings("en");
  return routing.locales.flatMap((locale) => openings.map((o) => ({ locale, slug: o.slug })));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const opening = await getPublicOpeningBySlug(slug, locale);
  if (!opening) {
    const { text } = resolveCareersView(await readCareersPageSettings(), locale);
    return { title: text.notFoundTitle, robots: { index: false } };
  }
  const description = opening.summary || resolveCareersView(await readCareersPageSettings(), locale).text.metaListDescription;
  return {
    title: opening.title,
    description,
    alternates: {
      canonical: `/${locale}/work/${slug}`,
      languages: Object.fromEntries(routing.locales.map((l) => [l, `/${l}/work/${slug}`])),
    },
    openGraph: { title: opening.title, description, url: `/${locale}/work/${slug}`, type: "website" },
  };
}

export default async function OpeningPage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [opening, all, settings] = await Promise.all([
    getPublicOpeningBySlug(slug, locale),
    listPublicOpenings(locale),
    readCareersPageSettings(),
  ]);
  if (!opening) notFound();

  return (
    <SiteLayout navbarSolidTone="dark">
      <OpeningDetail opening={opening} all={all} c={resolveCareersView(settings, locale, await readCareersOptions())} />
    </SiteLayout>
  );
}
