import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

let stored: unknown = null;
vi.mock("@/lib/cms/server/cms-document.server", () => ({
  readCmsDocumentData: async () => stored,
  writeCmsDocumentData: async (_id: string, _area: string, doc: unknown) => {
    stored = JSON.parse(JSON.stringify(doc));
  },
}));
vi.mock("@/lib/cms/server/strict-read", () => ({
  readCmsDocumentChecked: async () => stored,
}));

describe("FAQ deletes persist", () => {
  it("does not resurrect deleted seed FAQs or categories on reload", async () => {
    const repo = await import("@/lib/cms/repositories/faqs-repository");
    const srv = await import("@/lib/cms/server/faqs.server");
    const seeds = repo.getDefaultFaqItems();
    const faqId = seeds[0].id;
    const catId = seeds[seeds.length - 1].categoryId;
    const catFaqIds = seeds.filter((f) => f.categoryId === catId).map((f) => f.id);

    expect(await srv.deleteFaqItemDurable(faqId)).toBe(true);
    expect(await srv.deleteFaqCategoryDurable(catId)).toBe(true);

    // simulate a cold instance: reset the in-memory cache from the stored doc
    repo.replaceFaqsCache({ categories: repo.getDefaultFaqCategories(), faqs: repo.getDefaultFaqItems() });
    const doc = await srv.readFaqsDurable();
    expect(doc.faqs.some((f) => f.id === faqId)).toBe(false);
    expect(doc.categories.some((c) => c.id === catId)).toBe(false);
    catFaqIds.forEach((id) => expect(doc.faqs.some((f) => f.id === id)).toBe(false));
  });
});
