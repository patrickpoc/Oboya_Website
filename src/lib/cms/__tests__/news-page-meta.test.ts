import { describe, expect, it } from "vitest";
import { normalizeNewsPageSettings } from "@/lib/cms/repositories/news-page-repository";
import en from "../../../../messages/en/newsPage.json";
import ptBR from "../../../../messages/pt-BR/newsPage.json";
import es from "../../../../messages/es/newsPage.json";
import zhCN from "../../../../messages/zh-CN/newsPage.json";

describe("news page meta", () => {
  it("metaTitle defaults to the messages files and metaDescription is empty", () => {
    const s = normalizeNewsPageSettings(undefined);
    expect(s.metaTitle).toEqual({ en: en.metaTitle, "pt-BR": ptBR.metaTitle, es: es.metaTitle, "zh-CN": zhCN.metaTitle });
    expect(Object.values(s.metaDescription).every((v) => v === "")).toBe(true);
  });

  it("fills a blank metaTitle locale but leaves metaDescription blank", () => {
    const s = normalizeNewsPageSettings({
      metaTitle: { en: "Custom", es: "  " },
      metaDescription: { en: "Desc", "pt-BR": " " },
    });
    expect(s.metaTitle.en).toBe("Custom");
    expect(s.metaTitle.es).toBe(es.metaTitle);
    expect(s.metaDescription.en).toBe("Desc");
    expect(s.metaDescription["pt-BR"]).toBe("");
  });
});
