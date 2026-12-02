import { describe, expect, it } from "vitest";
import { resolveBlogPostAuthor } from "@/lib/cms/blog-author-resolve";
import { normalizeBlogPost, type CmsBlogPost } from "@/lib/cms/repositories/blog-repository";

const authors = [{ id: "marketing", name: "Marketing Renamed", email: "m@oboya.cc" }];

describe("resolveBlogPostAuthor", () => {
  it("uses the current author name for a valid id", () => {
    expect(resolveBlogPostAuthor({ author: "Marketing Team", authorId: "marketing" }, authors)).toBe("Marketing Renamed");
  });
  it("keeps the stored name when there is no id", () => {
    expect(resolveBlogPostAuthor({ author: "Marketing Team" }, authors)).toBe("Marketing Team");
  });
  it("keeps the stored name when the id no longer exists", () => {
    expect(resolveBlogPostAuthor({ author: "Gone", authorId: "deleted" }, authors)).toBe("Gone");
  });
});

describe("normalizeBlogPost authorId", () => {
  it("trims the id and drops blanks", () => {
    const base = { id: "a", slug: "a", author: "X", categoryId: "c", crops: [] } as unknown as CmsBlogPost;
    expect(normalizeBlogPost({ ...base, authorId: "  marketing " }).authorId).toBe("marketing");
    expect(normalizeBlogPost({ ...base, authorId: "  " }).authorId).toBeUndefined();
  });
});

describe("normalizeBlogPost seo", () => {
  const base = { id: "a", slug: "a", author: "X", categoryId: "c", crops: [] } as unknown as CmsBlogPost;
  it("defaults missing seo to empty strings", () => {
    expect(normalizeBlogPost(base).seo).toEqual({
      title: { en: "", "pt-BR": "", es: "", "zh-CN": "" },
      description: { en: "", "pt-BR": "", es: "", "zh-CN": "" },
    });
  });
  it("trims, caps lengths, drops non-strings and unsafe ogImage", () => {
    const seo = normalizeBlogPost({
      ...base,
      seo: { title: { en: ` ${"t".repeat(300)} `, es: 5 }, description: { en: "d".repeat(900) }, ogImage: "https://evil.example/x.png" },
    } as unknown as CmsBlogPost).seo;
    expect(seo.title.en).toHaveLength(200);
    expect(seo.title.es).toBe("");
    expect(seo.description.en).toHaveLength(500);
    expect(seo.ogImage).toBeUndefined();
    expect(normalizeBlogPost({ ...base, seo: { ogImage: "/uploads/a.png" } } as unknown as CmsBlogPost).seo.ogImage).toBe("/uploads/a.png");
  });
});
