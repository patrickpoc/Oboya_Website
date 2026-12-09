import type { CmsBlogPost } from "@/lib/cms/repositories/blog-repository";
import type { CmsCaseStudy } from "@/lib/cms/repositories/case-studies-repository";
import { MAX_CATEGORY_RELATED } from "@/lib/cms/repositories/solutions-page-repository";

type Study = Pick<CmsCaseStudy, "id" | "status">;
type Post = Pick<CmsBlogPost, "id" | "status" | "publishedAt" | "crops" | "categoryId">;

function isLive(post: Post, now: number): boolean {
  if (post.status !== "published") return false;
  const at = post.publishedAt ? Date.parse(post.publishedAt) : NaN;
  return Number.isNaN(at) || at <= now;
}

/** Whether a post belongs under this crop filter ("all" takes every post). */
export function postMatchesCrop(post: Post, cropId: string): boolean {
  if (cropId === "all") return true;
  return ((post.crops as string[] | undefined) ?? []).includes(cropId);
}

function pickByIds<T extends { id: string }>(ids: string[], items: T[], ok: (item: T) => boolean): T[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const seen = new Set<string>();
  const out: T[] = [];
  for (const id of ids) {
    const item = byId.get(id);
    if (!item || seen.has(id) || !ok(item)) continue;
    seen.add(id);
    out.push(item);
  }
  return out;
}

/** Shared picker: manual studies (else fallback ids) and manual insights first, then `match`ed posts newest first. */
export function resolveRelatedContent<S extends Study, P extends Post>(input: {
  caseStudyIds: string[];
  fallbackCaseStudyIds?: string[];
  insightIds: string[];
  match: (post: P) => boolean;
  studies: S[];
  posts: P[];
  now?: number;
  max?: number;
}): { caseStudies: S[]; insights: P[] } {
  const now = input.now ?? Date.now();
  const max = input.max ?? MAX_CATEGORY_RELATED;
  const studyIds = input.caseStudyIds.length ? input.caseStudyIds : (input.fallbackCaseStudyIds ?? []);
  const caseStudies = pickByIds(studyIds, input.studies, (s) => s.status === "published").slice(0, max);
  const manual = pickByIds(input.insightIds, input.posts, (p) => isLive(p, now));
  const taken = new Set(manual.map((p) => p.id));
  const auto = input.posts
    .filter((p) => !taken.has(p.id) && isLive(p, now) && input.match(p))
    .sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
  return { caseStudies, insights: [...manual, ...auto].slice(0, max) };
}

/** Solutions crop filter: featured case studies as given; insights = manual picks, then posts tagged with the crop. */
export function resolveCropRelated<S extends Study, P extends Post>(input: {
  cropId: string;
  caseStudyIds: string[];
  insightIds: string[];
  studies: S[];
  posts: P[];
  now?: number;
}): { caseStudies: S[]; insights: P[] } {
  return resolveRelatedContent({
    caseStudyIds: input.caseStudyIds,
    insightIds: input.insightIds,
    match: (p) => postMatchesCrop(p, input.cropId),
    studies: input.studies,
    posts: input.posts,
    now: input.now,
  });
}

/** Oboya Terra auto-match: posts that mention "Oboya Terra" / "Terra" in the English title or excerpt. */
export function postMentionsTerra(post: { title?: { en?: string }; excerpt?: { en?: string } }): boolean {
  return /\bterra\b/i.test(`${post.title?.en ?? ""} ${post.excerpt?.en ?? ""}`);
}
