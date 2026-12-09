import { Suspense } from "react";
import { SolutionsHero } from "@/components/solutions/SolutionsHero";
import { SolutionsExplorer } from "@/components/solutions/SolutionsExplorer";
import { SolutionsCta } from "@/components/solutions/SolutionsCta";
import { pickLocalized } from "@/lib/cms/utils";
import {
  readBlogCategories,
  readBlogPosts,
  readCaseStudies,
  readSolutionsFeaturedCaseStudies,
  readSolutionsPageSettings,
} from "@/lib/cms/readers";
import type { CategoryPageTextKey } from "@/lib/cms/repositories/solutions-page-repository";
import { resolveCropRelated } from "@/lib/solutions/related-content";
import { toRelatedItems } from "@/lib/solutions/related-items";
import { getLocale, getTranslations } from "next-intl/server";

const DEFAULT_CTA_IMAGE = "/assets/homepage/cta-flowers-field.jpg";

export async function SolutionsPageContent() {
  const locale = await getLocale();
  const t = await getTranslations("solutionsPage");
  const [settings, byFilter, studies, posts, categories] = await Promise.all([
    readSolutionsPageSettings(),
    readSolutionsFeaturedCaseStudies(),
    readCaseStudies(),
    readBlogPosts(),
    readBlogCategories(),
  ]);
  /** CMS copy for this locale, else the messages fallback. */
  const text = (key: CategoryPageTextKey, fallbackKey: string) =>
    pickLocalized(settings.categoryPage.texts[key], locale).trim() || t(fallbackKey);
  const labels = {
    caseStudy: text("caseStudyTag", "featured.caseStudyTag"),
    blog: text("blogTag", "featured.blogTag"),
    news: text("newsTag", "featured.newsTag"),
    readArticle: text("readArticle", "featured.readArticle"),
    readCaseStudy: text("readCaseStudy", "featured.readCaseStudy"),
  };
  const relatedByFilter = Object.fromEntries(
    settings.crops.map((crop) => {
      const { caseStudies, insights } = resolveCropRelated({
        cropId: crop.id,
        // Editor picks, or the previous fallback (2 newest) when none are picked.
        caseStudyIds: (byFilter[crop.id] ?? []).map((s) => s.id),
        insightIds: crop.featuredInsightIds,
        studies,
        posts,
      });
      return [crop.id, toRelatedItems({ caseStudies, insights, categories, locale, labels })];
    })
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
          relatedByFilter={relatedByFilter}
          labels={{
            relatedTitle: text("featuredTitle", "featured.title"),
            headingAll: text("headingAll", "explorer.headingAll"),
            challengesTitle: text("challengesLabel", "explorer.challengesTitle"),
          }}
        />
      </Suspense>
      <SolutionsCta
        title={pickLocalized(settings.cta.title, locale)}
        description={pickLocalized(settings.cta.description, locale)}
        buttonLabel={pickLocalized(settings.cta.buttonLabel, locale)}
        href={settings.cta.href}
        imageSrc={settings.cta.image || DEFAULT_CTA_IMAGE}
      />
    </>
  );
}
