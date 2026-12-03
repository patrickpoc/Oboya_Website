import type { CmsCaseStudy } from "@/lib/cms/repositories/case-studies-repository";
import type { SolutionsPageSettings } from "@/lib/cms/repositories/solutions-page-repository";

/** Per filter id, published case studies in editor order (missing/unpublished skipped); empty falls back to the 2 newest. */
export function resolveFeaturedCaseStudies(
  settings: Pick<SolutionsPageSettings, "crops">,
  studies: CmsCaseStudy[]
): Record<string, CmsCaseStudy[]> {
  const byId = new Map(studies.map((s) => [s.id, s]));
  // Until an admin picks cases, keep the previous behaviour: 2 newest published.
  const newest = studies
    .filter((s) => s.status === "published")
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))
    .slice(0, 2);
  const out: Record<string, CmsCaseStudy[]> = {};
  for (const crop of settings.crops) {
    const picked = (crop.featuredCaseStudyIds ?? []).flatMap((id) => {
      const study = byId.get(id);
      return study && study.status === "published" ? [study] : [];
    });
    out[crop.id] = picked.length ? picked : newest;
  }
  return out;
}

/** Ids newly added in `next` (vs `previous`) that are not published among `studies`. */
export function findUnknownFeaturedIds(
  next: Pick<SolutionsPageSettings, "crops">,
  previous: Pick<SolutionsPageSettings, "crops">,
  studies: CmsCaseStudy[]
): string[] {
  const known = new Set(studies.filter((s) => s.status === "published").map((s) => s.id));
  const before = new Set(previous.crops.flatMap((c) => c.featuredCaseStudyIds ?? []));
  return next.crops
    .flatMap((c) => c.featuredCaseStudyIds ?? [])
    .filter((id) => !known.has(id) && !before.has(id));
}
