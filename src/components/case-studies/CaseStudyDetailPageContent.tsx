import { getTranslations } from "next-intl/server";
import { CaseStudyDetailHero } from "@/components/case-studies/CaseStudyDetailHero";
import { CaseStudyHeroImage } from "@/components/case-studies/CaseStudyHeroImage";
import { CaseStudyPerspective } from "@/components/case-studies/CaseStudyPerspective";
import { CaseStudyStorySection } from "@/components/case-studies/CaseStudyStorySection";
import { CaseStudyTextBlock } from "@/components/case-studies/CaseStudyTextBlock";
import { readCaseStudiesPageSettings } from "@/lib/cms/readers";
import { pickLocalized } from "@/lib/cms/utils";
import type { CmsCaseStudy } from "@/lib/cms/repositories/case-studies-repository";

interface CaseStudyDetailPageContentProps {
  study: CmsCaseStudy;
  locale: string;
}

const FALLBACK_IMAGES = [
  "/assets/homepage/greenhouse-technology.webp",
  "/assets/homepage/asia-pacific-expansion.webp",
] as const;

function storyImage(study: CmsCaseStudy, index: number) {
  return study.images[index] || study.gallery[index] || FALLBACK_IMAGES[index] || FALLBACK_IMAGES[0];
}

export async function CaseStudyDetailPageContent({
  study,
  locale,
}: CaseStudyDetailPageContentProps) {
  const [t, s] = await Promise.all([
    getTranslations("caseStudies"),
    readCaseStudiesPageSettings(),
  ]);
  const resultLabel = pickLocalized(s.resultLabel, locale);
  const title = pickLocalized(study.title, locale);
  const challenge = pickLocalized(study.challenge, locale);
  const solution = pickLocalized(study.solution, locale);
  const implementation = pickLocalized(study.implementation, locale);
  const results = pickLocalized(study.results, locale);
  const quote = pickLocalized(
    study.testimonial?.quote ?? { en: "", "pt-BR": "", es: "", "zh-CN": "" },
    locale
  );

  return (
    <>
      <CaseStudyDetailHero
        title={title}
        backLabel={t("backToHub")}
        clientLabel={pickLocalized(s.factClient, locale)}
        client={study.client}
        industryLabel={pickLocalized(s.factIndustry, locale)}
        industry={study.industry}
        countryLabel={pickLocalized(s.factCountry, locale)}
        country={study.country}
        timelineLabel={t("factTimeline")}
        timeline={pickLocalized(study.timeline, locale).trim()}
        metric={pickLocalized(study.metric, locale).trim()}
      />

      <CaseStudyHeroImage src={study.coverImage} alt={title} />

      <CaseStudyStorySection
        imageSrc={storyImage(study, 0)}
        imageAlt={`${title} — ${t("challengeLabel")}`}
        imagePosition="right"
      >
        <CaseStudyTextBlock label={t("challengeLabel")} body={challenge} />
        <CaseStudyTextBlock label={t("solutionLabel")} body={solution} />
      </CaseStudyStorySection>

      <CaseStudyStorySection
        imageSrc={storyImage(study, 1)}
        imageAlt={`${title} — ${resultLabel}`}
        imagePosition="left"
      >
        <CaseStudyTextBlock
          label={t("implementationLabel")}
          body={implementation}
        />
        <CaseStudyTextBlock label={resultLabel} body={results} />
      </CaseStudyStorySection>

      <CaseStudyPerspective
        title={t("clientPerspective")}
        quote={quote}
        author={study.testimonial ? pickLocalized(study.testimonial.author, locale) : ""}
        company={study.testimonial ? pickLocalized(study.testimonial.company, locale) : ""}
      />
    </>
  );
}
