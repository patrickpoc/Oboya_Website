import { describe, expect, it } from "vitest";
import { postMentionsTerra, resolveCropRelated, resolveRelatedContent } from "@/lib/solutions/related-content";
import { normalizeOboyaTerraSettings } from "@/lib/cms/repositories/oboya-terra-repository";
import { normalizeSolutionsPageSettings } from "@/lib/cms/repositories/solutions-page-repository";

const post = (id: string, o: Partial<{ status: string; publishedAt: string; crops: string[]; categoryId: string }> = {}) => ({
  id,
  status: (o.status ?? "published") as "published",
  publishedAt: o.publishedAt ?? "2026-01-01T00:00:00Z",
  crops: (o.crops ?? []) as ("flowers" | "vegetables" | "fruits")[],
  categoryId: o.categoryId ?? "company-news",
});
const study = (id: string, status = "published") => ({ id, status: status as "published" });
const NOW = Date.parse("2026-06-01T00:00:00Z");
const ids = (list: { id: string }[]) => list.map((x) => x.id);

describe("resolveCropRelated", () => {
  it("manual insights first, then crop-tagged posts newest first, capped at 3", () => {
    const posts = [
      post("old", { crops: ["flowers"], publishedAt: "2025-01-01T00:00:00Z" }),
      post("new", { crops: ["flowers"], publishedAt: "2026-03-01T00:00:00Z" }),
      post("mid", { crops: ["flowers"], publishedAt: "2025-06-01T00:00:00Z" }),
      post("pick"),
      post("other", { crops: ["fruits"] }),
    ];
    const out = resolveCropRelated({ cropId: "flowers", caseStudyIds: [], insightIds: ["pick", "pick"], studies: [], posts, now: NOW });
    expect(ids(out.insights)).toEqual(["pick", "new", "mid"]);
  });

  it("dedupes manual picks that also match automatically", () => {
    const posts = [post("a", { crops: ["fruits"] }), post("b", { crops: ["fruits"] })];
    const out = resolveCropRelated({ cropId: "fruits", caseStudyIds: [], insightIds: ["b"], studies: [], posts, now: NOW });
    expect(ids(out.insights)).toEqual(["b", "a"]);
  });

  it("filters drafts, scheduled posts and unpublished/missing studies", () => {
    const posts = [
      post("draft", { status: "draft", crops: ["flowers"] }),
      post("future", { crops: ["flowers"], publishedAt: "2027-01-01T00:00:00Z" }),
      post("manualDraft", { status: "draft" }),
    ];
    const out = resolveCropRelated({
      cropId: "flowers",
      caseStudyIds: ["s1", "s2", "missing"],
      insightIds: ["manualDraft"],
      studies: [study("s1", "draft"), study("s2")],
      posts,
      now: NOW,
    });
    expect(out.insights).toEqual([]);
    expect(ids(out.caseStudies)).toEqual(["s2"]);
  });

  it("caps case studies at 3 and keeps order; All Crops takes any post", () => {
    const out = resolveCropRelated({
      cropId: "all",
      caseStudyIds: ["d", "c", "b", "a"],
      insightIds: [],
      studies: ["a", "b", "c", "d"].map((id) => study(id)),
      posts: [post("x"), post("y", { crops: ["fruits"] })],
      now: NOW,
    });
    expect(ids(out.caseStudies)).toEqual(["d", "c", "b"]);
    expect(ids(out.insights).sort()).toEqual(["x", "y"]);
  });

  it("normalizes crop insight ids and category texts", () => {
    const s = normalizeSolutionsPageSettings({
      hero: {},
      crops: [{ id: "flowers", featuredInsightIds: ["a", "a", 1, "b", "c", "d"] }],
    });
    expect(s.crops[0]!.featuredInsightIds).toEqual(["a", "b", "c"]);
    expect(s.categoryPage.texts.featuredTitle.en).toBe("Featured Insights & Case Studies");
    expect(s.crops.every((c) => c.description.en === "")).toBe(true);
  });
});

describe("oboya terra related", () => {
  it("manual picks first, then posts mentioning Terra; normalizes ids", () => {
    const posts = [
      { ...post("t1"), title: { en: "Oboya Terra launch" }, excerpt: { en: "" } },
      { ...post("x"), title: { en: "Terrace gardens" }, excerpt: { en: "" } },
      { ...post("m"), title: { en: "Manual" }, excerpt: { en: "" } },
    ];
    const out = resolveRelatedContent({ caseStudyIds: [], insightIds: ["m"], match: postMentionsTerra, studies: [], posts, now: NOW });
    expect(ids(out.insights)).toEqual(["m", "t1"]);
    const s = normalizeOboyaTerraSettings({ related: { insightIds: ["a", "a", "b", "c", "d"] } });
    expect(s.related.insightIds).toEqual(["a", "b", "c"]);
    expect(s.related.title.en).toBe("Featured Case Studies & Related Insights");
  });
});
