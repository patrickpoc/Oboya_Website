import { Suspense } from "react";
import { SolutionsHero } from "@/components/solutions/SolutionsHero";
import { SolutionsExplorer } from "@/components/solutions/SolutionsExplorer";
import { SolutionsCta } from "@/components/solutions/SolutionsCta";
import { pickLocalized } from "@/lib/cms/utils";
import { readSolutionsPageSettingsDurable } from "@/lib/cms/server/solutions-page.server";
import { readSolutionsFeaturedCaseStudies } from "@/lib/cms/readers";
import { splitCaseStudyExcerpt } from "@/lib/case-studies/excerpt";
import { getLocale, getTranslations } from "next-intl/server";

const FALLBACK_COVER = "/assets/homepage/greenhouse-technology.webp";

export async function SolutionsPageContent() {
  const locale = await getLocale();
  const settings = await readSolutionsPageSettingsDurable();
  const t = await getTranslations("solutionsPage.featured");
  const dateFmt = new Intl.DateTimeFormat(locale, {
    dateStyle: "long",
    timeZone: "UTC",
  });
  const byFilter = await readSolutionsFeaturedCaseStudies();
  const featuredByFilter = Object.fromEntries(
    Object.entries(byFilter).map(([filterId, list]) => [
      filterId,
      list.slice(0, 4).map((s) => ({
        id: s.id,
        href: `/case-studies/${s.slug}`,
        title: pickLocalized(s.title, locale),
        date: dateFmt.format(new Date(s.createdAt)),
        excerpt: splitCaseStudyExcerpt(pickLocalized(s.excerpt, locale))[0] ?? "",
        category: s.industry,
        imageSrc: s.coverImage || FALLBACK_COVER,
      })),
    ])
  );

  return (
    <>
      <SolutionsHero
        headline={pickLocalized(settings.hero.headline, locale)}
        body={pickLocalized(settings.hero.body, locale)}
      />
      <Suspense fallback={null}>
        <SolutionsExplorer
          settings={settings}
          featuredByFilter={featuredByFilter}
          featuredLabels={{
            title: t("title"),
            tagLabel: t("caseStudyTag"),
            readLabel: t("readArticle"),
          }}
        />
      </Suspense>
      <SolutionsCta
        title={pickLocalized(settings.cta.title, locale)}
        description={pickLocalized(settings.cta.description, locale)}
        buttonLabel={pickLocalized(settings.cta.buttonLabel, locale)}
        href={settings.cta.href}
        imageSrc="/assets/homepage/cta-flowers-field.jpg"
      />
    </>
  );
}
