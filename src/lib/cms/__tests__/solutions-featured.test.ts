import { describe, expect, it } from "vitest";
import {
  createDefaultSolutionsPageSettings,
  normalizeSolutionsPageSettings,
  MAX_FEATURED_CASE_STUDIES,
} from "@/lib/cms/repositories/solutions-page-repository";
import type { CmsCaseStudy } from "@/lib/cms/repositories/case-studies-repository";
import { findUnknownFeaturedIds, resolveFeaturedCaseStudies } from "@/lib/cms/solutions-featured";

const study = (id: string, status: string) => ({ id, status }) as unknown as CmsCaseStudy;
const withIds = (ids: unknown) => {
  const d = createDefaultSolutionsPageSettings();
  const { featuredCaseStudyIds: _f, ...rest } = d.crops[1]!;
  return normalizeSolutionsPageSettings({ crops: [ids === undefined ? rest : { ...rest, featuredCaseStudyIds: ids }] });
};

describe("solutions featured case studies", () => {
  it("defaults to empty when missing", () => {
    expect(withIds(undefined).crops[0]!.featuredCaseStudyIds).toEqual([]);
  });

  it("dedupes, drops invalid, caps, keeps order", () => {
    const out = withIds(["b", "a", "b", 3, " ", "c", "d", "e", "f"]);
    expect(out.crops[0]!.featuredCaseStudyIds).toEqual(["b", "a", "c", "d"].slice(0, MAX_FEATURED_CASE_STUDIES));
  });

  it("flags only newly added unknown ids", () => {
    const prev = withIds(["gone"]);
    const next = withIds(["gone", "ok", "typo"]);
    expect(findUnknownFeaturedIds(next, prev, [study("ok", "published")])).toEqual(["typo"]);
  });

  it("resolution skips missing and unpublished, keeps order", () => {
    const s = withIds(["c", "x", "b", "a"]);
    const out = resolveFeaturedCaseStudies(s, [study("a", "published"), study("b", "draft"), study("c", "published")]);
    expect(out[s.crops[0]!.id]!.map((c) => c.id)).toEqual(["c", "a"]);
  });
});

describe("solutions featured fallback", () => {
  it("falls back to 2 newest published when empty or all unpublished", () => {
    const mk = (id: string, status: string, createdAt: string) =>
      ({ id, status, createdAt }) as unknown as CmsCaseStudy;
    const all = [mk("a", "published", "2024"), mk("b", "published", "2026"), mk("c", "published", "2025"), mk("d", "draft", "2027")];
    const empty = resolveFeaturedCaseStudies(withIds([]), all);
    const id = Object.keys(empty)[0]!;
    expect(empty[id]!.map((c) => c.id)).toEqual(["b", "c"]);
    expect(resolveFeaturedCaseStudies(withIds(["d"]), all)[id]!.map((c) => c.id)).toEqual(["b", "c"]);
  });
});
