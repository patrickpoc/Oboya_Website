import { describe, expect, it } from "vitest";
import {
  CASE_STUDIES_PAGE_DEFAULT_TEXT,
  CASE_STUDIES_PAGE_TEXT_KEYS,
  normalizeCaseStudiesPageSettings,
} from "@/lib/cms/repositories/case-studies-page-repository";

describe("normalizeCaseStudiesPageSettings", () => {
  it("seeds every key from the current messages", () => {
    const s = normalizeCaseStudiesPageSettings(undefined);
    for (const key of CASE_STUDIES_PAGE_TEXT_KEYS) {
      expect(Object.keys(s[key]).sort()).toEqual(["en", "es", "pt-BR", "zh-CN"]);
    }
    expect(s.heroTitle.en).toBe("Real Challenges. Measurable Results.");
    expect(s.heroBody.en).toBe(CASE_STUDIES_PAGE_DEFAULT_TEXT.heroBody.en);
    expect(s.introTitle.en).toBe("Every Operation has\nits own Challenges");
    expect(s.metaDescription.en).toBe(CASE_STUDIES_PAGE_DEFAULT_TEXT.metaDescription.en);
  });

  it("fills blank/missing locales with that locale default", () => {
    const s = normalizeCaseStudiesPageSettings({ heroTitle: { en: "Custom", es: "  " } });
    expect(s.heroTitle.en).toBe("Custom");
    expect(s.heroTitle.es).toBe(CASE_STUDIES_PAGE_DEFAULT_TEXT.heroTitle.es);
    expect(s.emptyState).toEqual(CASE_STUDIES_PAGE_DEFAULT_TEXT.emptyState);
  });
});
