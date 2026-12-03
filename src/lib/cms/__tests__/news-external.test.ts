import { describe, expect, it } from "vitest";
import {
  externalHref,
  findIdenticalLocales,
  mapHtmlLangToLocale,
  normalizeExternalUrl,
  validateBlogPostForSave,
} from "@/lib/cms/news-external";
import { normalizeBlogPost, type CmsBlogPost } from "@/lib/cms/repositories/blog-repository";
import type { BlogCategory } from "@/lib/cms/repositories/blog-categories-repository";

const loc = (en = "", pt = "", es = "", zh = "") => ({ en, "pt-BR": pt, es, "zh-CN": zh });
const cats: BlogCategory[] = [
  { id: "media-coverage", slug: "media-coverage", scope: "news", name: loc("M", "M", "M", "M") },
  { id: "industry-trends", slug: "industry-trends", scope: "blog", name: loc("I", "I", "I", "I") },
];
const base = (over: Partial<CmsBlogPost> = {}): CmsBlogPost => ({
  id: "x", slug: "x", title: loc("T"), excerpt: loc(), body: loc(), author: "", categoryId: "media-coverage",
  relatedPostIds: [], crops: [], featured: false, status: "draft",
  seo: { title: loc(), description: loc() }, createdAt: "", updatedAt: "",
  kind: "external", externalUrl: "https://example.com/a", sourceName: "Ex", ...over,
});
const full = loc("T en", "T pt", "T es", "T zh");

describe("normalizeExternalUrl", () => {
  it.each([
    ["https://Example.com/a#frag", "https://example.com/a"],
    [" https://example.com/a?x=1 ", "https://example.com/a?x=1"],
  ])("normalizes %s", (input, out) => expect(normalizeExternalUrl(input)).toBe(out));
  it.each(["http://example.com", "javascript:alert(1)", "https://u:p@example.com", "nope", "", "https://x.com/" + "a".repeat(2100)])(
    "rejects %s",
    (input) => expect(normalizeExternalUrl(input)).toBeNull()
  );
});

describe("mapHtmlLangToLocale", () => {
  it.each([["en-US", "en"], ["pt", "pt-BR"], ["es_CO", "es"], ["zh-Hans", "zh-CN"], ["fr", null], ["", null]])("%s", (i, o) =>
    expect(mapHtmlLangToLocale(i)).toBe(o)
  );
});

describe("findIdenticalLocales", () => {
  it("flags copies, ignores empties", () => {
    expect(findIdenticalLocales(loc("Same", " same ", "Other", ""))).toEqual(["en", "pt-BR"]);
    expect(findIdenticalLocales(loc("", "", "", ""))).toEqual([]);
  });
});

describe("validateBlogPostForSave", () => {
  it("never restricts articles", () => {
    expect(validateBlogPostForSave(base({ kind: "article", externalUrl: undefined, status: "published" }), cats)).toEqual({ ok: true });
  });
  it("accepts a draft with only the en title", () => {
    expect(validateBlogPostForSave(base(), cats)).toEqual({ ok: true });
  });
  it("requires url and news category even for drafts", () => {
    const r = validateBlogPostForSave(base({ externalUrl: "http://x.com", categoryId: "industry-trends" }), cats);
    expect(r).toEqual({ ok: false, errors: [{ field: "externalUrl" }, { field: "categoryId" }] });
  });
  it("blocks publishing with missing title locales", () => {
    const r = validateBlogPostForSave(base({ status: "published", title: loc("T", "T2", "", " ") }), cats);
    expect(r).toEqual({ ok: false, errors: [{ field: "title", locales: ["es", "zh-CN"] }] });
  });
  it("makes the excerpt all-or-nothing", () => {
    const partial = base({ status: "published", title: full, excerpt: loc("a", "b", "", "") });
    expect(validateBlogPostForSave(partial, cats)).toEqual({ ok: false, errors: [{ field: "excerpt", locales: ["es", "zh-CN"] }] });
    expect(validateBlogPostForSave(base({ status: "published", title: full }), cats)).toEqual({ ok: true });
    expect(validateBlogPostForSave(base({ status: "published", title: full, excerpt: loc("a", "b", "c", "d") }), cats)).toEqual({ ok: true });
  });
  it("requires the outlet name to publish", () => {
    expect(validateBlogPostForSave(base({ status: "scheduled", title: full, sourceName: " " }), cats)).toEqual({
      ok: false,
      errors: [{ field: "sourceName" }],
    });
  });
  it("rejects hotlinked featured images", () => {
    const r = validateBlogPostForSave(base({ featuredImage: "https://evil.example.com/a.jpg" }), cats);
    expect(r).toEqual({ ok: false, errors: [{ field: "featuredImage" }] });
    expect(validateBlogPostForSave(base({ featuredImage: "/uploads/a.jpg" }), cats)).toEqual({ ok: true });
  });
});

describe("normalizeBlogPost kind", () => {
  it("defaults old posts to article and drops external fields", () => {
    const old = { ...base(), kind: undefined, externalUrl: "https://x.com" } as CmsBlogPost;
    const n = normalizeBlogPost(old);
    expect(n.kind).toBe("article");
    expect(n.externalUrl).toBeUndefined();
  });
  it("keeps valid external fields and drops invalid urls", () => {
    expect(normalizeBlogPost(base({ externalUrl: "https://X.com/a#h" })).externalUrl).toBe("https://x.com/a");
    expect(normalizeBlogPost(base({ externalUrl: "http://x.com" })).externalUrl).toBeUndefined();
    expect(externalHref(normalizeBlogPost(base()))).toBe("https://example.com/a");
    expect(externalHref({ kind: "article", externalUrl: "https://x.com" })).toBeNull();
  });
});
