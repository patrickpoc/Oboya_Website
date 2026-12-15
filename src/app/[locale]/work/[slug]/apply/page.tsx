import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { SiteLayout } from "@/components/layouts/SiteLayout";
import { fill } from "@/components/work-with-us/careers-view";
import { resolveCareersView } from "@/components/work-with-us/careers-view.server";
import { readCareersOptions, readCareersPageSettings } from "@/lib/cms/readers";
import { ApplyShell } from "@/components/work-with-us/ApplyShell";
import { getPublicOpeningBySlug } from "@/lib/cms/server/careers-public.server";

export const revalidate = 3600;

type Props = { params: Promise<{ locale: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const opening = await getPublicOpeningBySlug(slug, locale);
  const { text } = resolveCareersView(await readCareersPageSettings(), locale);
  return {
    title: opening ? fill(text.metaApplyTitle, { title: opening.title }) : text.metaListTitle,
    robots: { index: false, follow: true },
    alternates: { canonical: `/${locale}/work/${slug}` },
  };
}

export default async function ApplyPage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const opening = await getPublicOpeningBySlug(slug, locale);
  if (!opening) notFound();

  return (
    <SiteLayout navbarSolidTone="dark">
      <ApplyShell
        opening={{ slug: opening.slug, title: opening.title }}
        c={resolveCareersView(await readCareersPageSettings(), locale, await readCareersOptions())}
      />
    </SiteLayout>
  );
}
