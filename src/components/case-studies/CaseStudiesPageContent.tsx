import { getTranslations } from "next-intl/server";
import { Container } from "@/components/ui/container";
import { CaseStudiesHero } from "@/components/case-studies/CaseStudiesHero";
import { CaseStudiesIntro } from "@/components/case-studies/CaseStudiesIntro";
import { CaseStudyContentBlock } from "@/components/case-studies/CaseStudyContentBlock";
import { pickLocalized } from "@/lib/cms/utils";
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
  const t = await getTranslations("caseStudies");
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
          {published.length === 0 ? (
            <p className="font-body text-base text-oboya-blue-dark/55">
              {t("emptyState")}
            </p>
          ) : (
            <div className="mx-auto flex w-full min-w-0 flex-col gap-[clamp(2.25rem,5vw,3.75rem)] lg:w-[90%]">
              {published.map((study, index) => {
                const title = pickLocalized(study.title, locale);
                // Results: first sentence of the results text (rich text stripped).
                const resultsText = pickLocalized(study.results, locale)
                  .replace(/<[^>]+>/g, " ")
                  .replace(/\s+/g, " ")
                  .trim();
                const results = resultsText.match(/^.*?[.!?](\s|$)/)?.[0].trim() ?? resultsText;
                const facts = [
                  { label: t("factClient"), value: study.client },
                  { label: t("factCountry"), value: study.country },
                  { label: t("factIndustry"), value: study.industry },
                ];

                return (
                  <CaseStudyContentBlock
                    key={study.id}
                    title={title}
                    facts={facts}
                    result={{ label: t("resultLabel"), value: results }}
                    imageSrc={coverSrc(study.coverImage)}
                    imageAlt={title}
                    href={`/case-studies/${study.slug}`}
                    ctaLabel={t("findOutMore")}
                    imagePosition={index % 2 === 0 ? "left" : "right"}
                  />
                );
              })}
            </div>
          )}
        </Container>
      </section>
    </>
  );
}
