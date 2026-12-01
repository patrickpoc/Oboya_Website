import { describe, expect, it } from "vitest";
import {
  DEFAULT_INNOVATION_PAGE_SETTINGS as D,
  localizeInnovationPage,
  normalizeInnovationPageSettings,
} from "@/lib/cms/repositories/innovation-page-repository";
import en from "../../../../messages/en/innovationPage.json";
import zh from "../../../../messages/zh-CN/innovationPage.json";

describe("innovation page defaults", () => {
  it("are seeded from the messages files for all locales", () => {
    expect(D.heroTitle.en).toBe(en.heroTitle);
    expect(D.valueItems[2].body["zh-CN"]).toBe(zh.value.items[2].body);
    expect(D.featuredItems.map((i) => i.href)).toEqual(["/oboya-terra", "/shop", "/solutions"]);
    expect(normalizeInnovationPageSettings(undefined)).toEqual(D);
  });
});

describe("normalizeInnovationPageSettings", () => {
  it("keeps fixed list sizes, falls back blank locales/images/links to defaults", () => {
    const out = normalizeInnovationPageSettings({
      heroTitle: { en: "X", es: "  " },
      heroImage: "https://evil.example/x.png",
      valueItems: [{ title: { en: "y".repeat(500) } }],
      featuredItems: [{ href: "javascript:alert(1)" }, { href: "//evil.com" }, { href: "/shop?x=1" }, { href: "/extra" }],
    });
    expect(out.heroTitle.en).toBe("X");
    expect(out.heroTitle.es).toBe(D.heroTitle.es);
    expect(out.heroImage).toBe(D.heroImage);
    expect(out.valueItems).toHaveLength(3);
    expect(out.valueItems[0].title.en).toHaveLength(300);
    expect(out.featuredItems).toHaveLength(3);
    expect(out.featuredItems.map((i) => i.href)).toEqual(["/oboya-terra", "/shop", "/shop?x=1"]);
  });

  it("localizes to plain strings with en fallback for unknown locale", () => {
    expect(localizeInnovationPage(D, "pt-BR").heroTitle).toBe(D.heroTitle["pt-BR"]);
    expect(localizeInnovationPage(D, "fr").heroTitle).toBe(D.heroTitle.en);
  });
});
