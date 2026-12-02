import { getLocale } from "next-intl/server";
import { PageIntroBanner } from "@/components/ui/PageIntroBanner";
import { readCaseStudiesPageSettings } from "@/lib/cms/readers";
import { pickLocalized } from "@/lib/cms/utils";

export async function CaseStudiesHero() {
  const [locale, s] = await Promise.all([getLocale(), readCaseStudiesPageSettings()]);

  return (
    <PageIntroBanner
      title={pickLocalized(s.heroTitle, locale)}
      body={pickLocalized(s.heroBody, locale)}
    />
  );
}
