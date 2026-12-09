import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { SiteLayout } from "@/components/layouts/SiteLayout";
import { resolveCareersView } from "@/components/work-with-us/careers-view.server";
import { readCareersOptions, readCareersPageSettings } from "@/lib/cms/readers";
import { ThanksContent } from "@/components/work-with-us/ThanksContent";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const { text } = resolveCareersView(await readCareersPageSettings(), locale);
  return { title: text.metaThanksTitle, robots: { index: false, follow: false } };
}

export default async function TalentPoolThanksPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <SiteLayout navbarSolidTone="dark">
      <ThanksContent talentPool c={resolveCareersView(await readCareersPageSettings(), locale, await readCareersOptions())} />
    </SiteLayout>
  );
}
