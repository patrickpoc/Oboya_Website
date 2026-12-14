import { buildJobPostingJsonLd, type PublicJobOpening } from "@/lib/cms/careers/public";
import { getWorldCountryByCode } from "@/lib/contact/world-countries";
import { JsonLd } from "@/components/seo/JsonLd";
import { siteConfig } from "@/constants/site";

export function JobPostingJsonLd({ opening, locale }: { opening: PublicJobOpening; locale: string }) {
  const ld = buildJobPostingJsonLd(opening, {
    url: `${siteConfig.url}/${locale}/work/${opening.slug}`,
    orgName: siteConfig.name,
    orgUrl: siteConfig.url,
    logoUrl: `${siteConfig.url}/icon.png`,
  }, (code) => getWorldCountryByCode(code)?.name);
  return <JsonLd data={ld} />;
}
