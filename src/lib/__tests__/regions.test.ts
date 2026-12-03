import { describe, expect, it } from "vitest";
import { availableRegions, matchesRegion, normalizeRegionSelection } from "../regions";
import { normalizeCaseStudy, getCaseStudies } from "../cms/repositories/case-studies-repository";
import { normalizeBlogPost, getBlogPosts } from "../cms/repositories/blog-repository";

describe("regions", () => {
  it("defaults missing or invalid data to all", () => {
    expect(normalizeRegionSelection(undefined)).toEqual({ all: true, ids: [] });
    expect(normalizeRegionSelection({ all: false, ids: ["mars"] })).toEqual({ all: true, ids: [] });
    expect(normalizeCaseStudy(getCaseStudies()[0]).regions?.all).toBe(true);
    expect(normalizeBlogPost(getBlogPosts()[0]).regions?.all).toBe(true);
  });
  it("dedupes, drops invalid, fixed order", () => {
    expect(
      normalizeRegionSelection({ all: false, ids: ["europe", "asia", "europe", "x"] }),
    ).toEqual({ all: false, ids: ["asia", "europe"] });
  });
  it("matchesRegion", () => {
    const eu = { regions: { all: false, ids: ["europe"] } };
    expect(matchesRegion({}, "asia")).toBe(true);
    expect(matchesRegion(eu, "europe")).toBe(true);
    expect(matchesRegion(eu, "asia")).toBe(false);
    expect(matchesRegion(eu, null)).toBe(true);
  });
  it("availableRegions only specific, fixed order", () => {
    expect(
      availableRegions([
        { regions: { all: false, ids: ["north-america", "africa"] } },
        {},
        { regions: { all: true, ids: [] } },
      ]),
    ).toEqual(["africa", "north-america"]);
  });
});
