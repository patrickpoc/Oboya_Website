import { getTranslations } from "next-intl/server";
import { Container } from "@/components/ui/container";
import { CaseStudiesHero } from "@/components/case-studies/CaseStudiesHero";
import { CaseStudiesIntro } from "@/components/case-studies/CaseStudiesIntro";
import { CaseStudiesList } from "@/components/case-studies/CaseStudiesList";
import { pickLocalized } from "@/lib/cms/utils";
import { readCaseStudiesPageSettings } from "@/lib/cms/readers";
import type { CmsCaseStudy } from "@/lib/cms/repositories/case-studies-repository";

interface CaseStudiesPageContentProps {
  studies: CmsCaseStudy[];
  locale: string;
}

const FALLBACK_COVER = "/assets/homepage/greenhouse-technology.webp";

function coverSrc(url: string) {
  if (!url) return FALLBACK_COVER;
  if (url.includes("images.unsplash.com")) {
    const base = url.split("?")[0];
    return `${base}?auto=format&fit=crop&w=1200&h=900&q=75`;
  }
  return url;
}

export async function CaseStudiesPageContent({
  studies,
  locale,
}: CaseStudiesPageContentProps) {
  const [t, s] = await Promise.all([
    getTranslations("caseStudies"),
    readCaseStudiesPageSettings(),
  ]);
  const published = studies.filter((s) => s.status === "published");

  return (
    <>
      <CaseStudiesHero />
      <CaseStudiesIntro />

      <section
        className="overflow-x-clip bg-white pb-[clamp(2rem,4.5vw,3.75rem)]"
        aria-label={t("showcaseTitle")}
      >
        <Container>
          <CaseStudiesList
            locale={locale}
            emptyText={pickLocalized(s.emptyState, locale)}
            items={published.map((study) => {
              const title = pickLocalized(study.title, locale);
              // Results: first sentence of the results text (rich text stripped).
              const resultsText = pickLocalized(study.results, locale)
                .replace(/<[^>]+>/g, " ")
                .replace(/\s+/g, " ")
                .trim();
              const results = resultsText.match(/^.*?[.!?](\s|$)/)?.[0].trim() ?? resultsText;
              const bullets = (study.resultBullets ?? [])
                .map((b) => (pickLocalized(b, locale) || b.en || "").trim())
                .filter(Boolean);
              return {
                id: study.id,
                regions: study.regions,
                block: {
                  title,
                  facts: [
                    { label: pickLocalized(s.factClient, locale), value: study.client },
                    { label: pickLocalized(s.factCountry, locale), value: study.country },
                    { label: pickLocalized(s.factIndustry, locale), value: study.industry },
                  ],
                  result: { label: pickLocalized(s.resultLabel, locale), value: results },
                  resultBullets: bullets,
                  metric: pickLocalized(study.metric, locale).trim(),
                  imageSrc: coverSrc(study.coverImage),
                  imageAlt: title,
                  href: `/case-studies/${study.slug}`,
                  ctaLabel: pickLocalized(s.findOutMore, locale),
                },
              };
            })}
          />
        </Container>
      </section>
    </>
  );
}
