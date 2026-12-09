import type { RelatedContentItem } from "@/components/solutions/RelatedContentSection";
import { splitCaseStudyExcerpt } from "@/lib/case-studies/excerpt";
import { externalHref } from "@/lib/cms/news-external";
import { isNewsPost, type BlogCategory } from "@/lib/cms/repositories/blog-categories-repository";
import type { CmsBlogPost } from "@/lib/cms/repositories/blog-repository";
import type { CmsCaseStudy } from "@/lib/cms/repositories/case-studies-repository";
import { pickLocalized } from "@/lib/cms/utils";

export interface RelatedItemLabels {
  caseStudy: string;
  blog: string;
  news: string;
  readArticle: string;
  readCaseStudy: string;
}

const FALLBACK_IMAGE = "/assets/homepage/greenhouse-technology.webp";

/** Card props for the related grid: case studies first, then posts (locale-aware). */
export function toRelatedItems(input: {
  caseStudies: CmsCaseStudy[];
  insights: CmsBlogPost[];
  categories: BlogCategory[];
  locale: string;
  labels: RelatedItemLabels;
}): RelatedContentItem[] {
  const { locale, labels } = input;
  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" });
  const date = (iso?: string) => {
    const at = iso ? new Date(iso) : null;
    return at && !Number.isNaN(at.getTime()) ? fmt.format(at) : "";
  };
  const catName = new Map(input.categories.map((c) => [c.id, pickLocalized(c.name, locale)]));
  const studies: RelatedContentItem[] = input.caseStudies.map((s) => ({
    id: `cs-${s.id}`,
    href: `/case-studies/${s.slug}`,
    kindLabel: labels.caseStudy,
    category: s.industry,
    title: pickLocalized(s.title, locale),
    date: date(s.createdAt),
    excerpt: splitCaseStudyExcerpt(pickLocalized(s.excerpt, locale))[0] ?? "",
    imageSrc: s.coverImage || FALLBACK_IMAGE,
    readLabel: labels.readCaseStudy,
  }));
  const posts: RelatedContentItem[] = input.insights.map((p) => {
    const news = isNewsPost(p, input.categories);
    const ext = externalHref(p);
    return {
      id: `post-${p.id}`,
      href: ext ?? `${news ? "/news" : "/blog"}/${p.slug}`,
      external: Boolean(ext),
      kindLabel: news ? labels.news : labels.blog,
      category: catName.get(p.categoryId),
      title: pickLocalized(p.title, locale),
      date: date(p.publishedAt),
      excerpt: pickLocalized(p.excerpt, locale),
      imageSrc: p.featuredImage,
      readLabel: labels.readArticle,
    };
  });
  return [...studies, ...posts];
}
