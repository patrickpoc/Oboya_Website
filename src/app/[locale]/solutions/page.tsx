import type { Metadata } from "next";
import { Suspense } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SiteLayout } from "@/components/layouts/SiteLayout";
import { SolutionsPageContent } from "@/components/solutions/SolutionsPageContent";
import { routing } from "@/i18n/routing";
import { siteConfig } from "@/constants/site";
import { pickLocalized } from "@/lib/cms/utils";
import { readSolutionsPageSettings } from "@/lib/cms/readers";

type Props = { params: Promise<{ locale: string }> };

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "solutionsPage" });
  const title = t("metaTitle");
  const { hero } = await readSolutionsPageSettings();
  const collapse = (v: string) => v.replace(/\s+/g, " ").trim();

  return {
    title,
    description: collapse(pickLocalized(hero.body, locale)),
    alternates: {
      languages: Object.fromEntries(
        routing.locales.map((loc) => [loc, `/${loc}/solutions`])
      ),
    },
    openGraph: {
      title: `${title} | ${siteConfig.name}`,
      description: collapse(pickLocalized(hero.headline, locale)),
    },
  };
}

export default async function SolutionsPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);

  return (
    <SiteLayout>
      <Suspense fallback={null}>
        <SolutionsPageContent />
      </Suspense>
    </SiteLayout>
  );
}
