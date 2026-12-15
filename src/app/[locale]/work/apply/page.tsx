import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { SiteLayout } from "@/components/layouts/SiteLayout";
import { resolveCareersView } from "@/components/work-with-us/careers-view.server";
import { readCareersOptions, readCareersPageSettings } from "@/lib/cms/readers";
import { ApplyShell } from "@/components/work-with-us/ApplyShell";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const { text } = resolveCareersView(await readCareersPageSettings(), locale);
  return {
    title: text.metaTalentPoolTitle,
    robots: { index: false, follow: true },
    alternates: { canonical: `/${locale}/work` },
  };
}

export default async function TalentPoolPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <SiteLayout navbarSolidTone="dark">
      <ApplyShell opening={null} c={resolveCareersView(await readCareersPageSettings(), locale, await readCareersOptions())} />
    </SiteLayout>
  );
}
