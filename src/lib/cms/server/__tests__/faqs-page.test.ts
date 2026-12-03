import { describe, expect, it, vi } from "vitest";
import en from "../../../../../messages/en/faqsPage.json";
import ptBR from "../../../../../messages/pt-BR/faqsPage.json";
import es from "../../../../../messages/es/faqsPage.json";
import zhCN from "../../../../../messages/zh-CN/faqsPage.json";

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

describe("FAQs page hero", () => {
  it("defaults equal the messages files for all locales", async () => {
    const { normalizeFaqsPageSettings } = await import("@/lib/cms/repositories/faqs-page-settings");
    const p = normalizeFaqsPageSettings(undefined);
    for (const [l, m] of [["en", en], ["pt-BR", ptBR], ["es", es], ["zh-CN", zhCN]] as const) {
      expect(p.heroTitle[l]).toBe(m.heroTitle);
      expect(p.heroSubtitle[l]).toBe(m.heroSubtitle);
    }
    const out = normalizeFaqsPageSettings({ heroTitle: { en: "X", es: "  " } });
    expect(out.heroTitle.en).toBe("X");
    expect(out.heroTitle.es).toBe(es.heroTitle);
  });

  it("is kept when a FAQ or category is saved or deleted afterwards", async () => {
    const repo = await import("@/lib/cms/repositories/faqs-repository");
    const srv = await import("@/lib/cms/server/faqs.server");
    const { normalizeFaqsPageSettings } = await import("@/lib/cms/repositories/faqs-page-settings");

    await srv.saveFaqsPageDurable(normalizeFaqsPageSettings({ heroTitle: { en: "Custom hero" } }));
    const seed = repo.getDefaultFaqItems()[0];
    await srv.saveFaqItemDurable({ ...seed, status: "draft" });
    await srv.deleteFaqItemDurable(repo.getDefaultFaqItems()[1].id);

    // cold instance: reload from the stored doc
    expect((stored as { page: { heroTitle: { en: string } } }).page.heroTitle.en).toBe("Custom hero");
    repo.replaceFaqsCache({ categories: repo.getDefaultFaqCategories(), faqs: repo.getDefaultFaqItems() });
    const doc = await srv.readFaqsDurable();
    expect(doc.page?.heroTitle.en).toBe("Custom hero");
  });
});
