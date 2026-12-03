import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const cmsGuard = vi.fn(async (..._a: unknown[]) => ({ user: { id: "u1" } }));
vi.mock("@/lib/cms/server/require-cms-auth", () => ({ cmsGuard }));
vi.mock("@/lib/cms/revalidate-site", () => ({ revalidateBlogPages: vi.fn() }));

const cats = [{ id: "media-coverage", slug: "media-coverage", scope: "news", name: {} }];
vi.mock("@/lib/cms/server/blog-categories.server", () => ({ readBlogCategoriesStrict: async () => cats }));

let stored: unknown[] = [];
const saveBlogPostDurable = vi.fn(async (p: unknown) => p);
vi.mock("@/lib/cms/server/blog-posts.server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/cms/server/blog-posts.server")>()),
  readBlogPostsStrict: async () => stored,
  saveBlogPostDurable: (p: unknown) => saveBlogPostDurable(p),
}));
const submitOrApply = vi.fn(async (input: { apply: () => Promise<unknown> }) => ({
  applied: true,
  result: await input.apply(),
}));
vi.mock("@/lib/cms/server/approvals.server", () => ({
  pendingApprovalResponse: vi.fn(),
  stripApprovalMeta: (b: unknown) => b,
  submitOrApply: (i: never) => submitOrApply(i),
  withApprovalErrors: (_m: string, fn: unknown) => fn,
}));

const loc = (en = "", pt = "", es = "", zh = "") => ({ en, "pt-BR": pt, es, "zh-CN": zh });
const external = (over: Record<string, unknown> = {}) => ({
  id: "news-ext-1", slug: "x", kind: "external", externalUrl: "https://news.example.com/a", sourceName: "Ex",
  categoryId: "media-coverage", status: "draft", title: loc("T"), excerpt: loc(), body: loc(),
  relatedPostIds: [], crops: [], featured: false, ...over,
});

const post = async (body: unknown) => {
  const { POST } = await import("../route");
  return POST(new Request("http://x/api/cms/blog-posts", { method: "POST", body: JSON.stringify(body) }));
};

describe("POST /api/cms/blog-posts external validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stored = [];
  });

  it("saves a draft external item with only the en title", async () => {
    expect((await post(external())).status).toBe(201);
    expect(saveBlogPostDurable).toHaveBeenCalledTimes(1);
  });

  it("returns 400 with fields when publishing with missing locales, before any change request", async () => {
    const res = await post(external({ status: "published", title: loc("T", "T", "", "") }));
    expect(res.status).toBe(400);
    expect((await res.json()).fields).toEqual([{ field: "title", locales: ["es", "zh-CN"] }]);
    expect(submitOrApply).not.toHaveBeenCalled();
  });

  it("blocks a partial excerpt", async () => {
    const res = await post(external({ status: "published", title: loc("a", "b", "c", "d"), excerpt: loc("a", "b", "", "") }));
    expect(res.status).toBe(400);
    expect((await res.json()).fields[0]).toMatchObject({ field: "excerpt", locales: ["es", "zh-CN"] });
  });

  it("rejects a hotlinked image and a blog-scope category", async () => {
    const res = await post(external({ featuredImage: "https://evil.example.com/a.jpg", categoryId: "industry-trends" }));
    expect(res.status).toBe(400);
    expect((await res.json()).fields.map((f: { field: string }) => f.field)).toEqual(["categoryId", "featuredImage"]);
  });

  it("does not let the post type change after creation", async () => {
    stored = [{ id: "news-ext-1", kind: "external" }];
    expect((await post(external({ kind: "article" }))).status).toBe(400);
  });

  it("leaves articles alone", async () => {
    expect((await post({ ...external(), kind: undefined, externalUrl: undefined, categoryId: "anything", status: "published" })).status).toBe(201);
  });
});
