import { describe, expect, it } from "vitest";
import {
  BLOG_PAGE_DEFAULT_TEXT,
  BLOG_PAGE_TEXT_KEYS,
  normalizeBlogPageSettings,
} from "@/lib/cms/repositories/blog-page-repository";

describe("normalizeBlogPageSettings", () => {
  it("seeds every key from the current messages", () => {
    const s = normalizeBlogPageSettings(undefined);
    for (const key of BLOG_PAGE_TEXT_KEYS) {
      expect(Object.keys(s[key]).sort()).toEqual(["en", "es", "pt-BR", "zh-CN"]);
    }
    expect(s.heroTitle.en).toBe("Insights for a Changing Industry");
    expect(s.heroBody.es).toBe(BLOG_PAGE_DEFAULT_TEXT.heroBody.es);
    expect(s.filterAll.en).toBe("All");
    expect(s.emptyCategory.en).toBe("No articles in this category.");
    expect(s.readMore.en).toBe("Read Article");
  });

  it("fills blank/missing locales with that locale default", () => {
    const s = normalizeBlogPageSettings({ heroTitle: { en: "Custom", es: "  " } });
    expect(s.heroTitle.en).toBe("Custom");
    expect(s.heroTitle.es).toBe(BLOG_PAGE_DEFAULT_TEXT.heroTitle.es);
    expect(s.emptyAll).toEqual(BLOG_PAGE_DEFAULT_TEXT.emptyAll);
  });
});
