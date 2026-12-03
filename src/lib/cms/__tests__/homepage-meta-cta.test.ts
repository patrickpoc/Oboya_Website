import { describe, expect, it } from "vitest";
import {
  getHomepageSettings,
  replaceHomepageSettingsCache,
  resetHomepageSettings,
  type HomepageSettings,
} from "@/lib/cms/repositories/homepage-repository";
import type { CmsLocale } from "@/lib/cms/types";
import metaEn from "../../../../messages/en/metadata.json";
import metaPt from "../../../../messages/pt-BR/metadata.json";
import metaEs from "../../../../messages/es/metadata.json";
import metaZh from "../../../../messages/zh-CN/metadata.json";
import ctaEn from "../../../../messages/en/homeCta.json";
import ctaPt from "../../../../messages/pt-BR/homeCta.json";
import ctaEs from "../../../../messages/es/homeCta.json";
import ctaZh from "../../../../messages/zh-CN/homeCta.json";

const META: Record<CmsLocale, typeof metaEn> = { en: metaEn, "pt-BR": metaPt, es: metaEs, "zh-CN": metaZh };
const CTA: Record<CmsLocale, typeof ctaEn> = { en: ctaEn, "pt-BR": ctaPt, es: ctaEs, "zh-CN": ctaZh };
const LOCALES: CmsLocale[] = ["en", "pt-BR", "es", "zh-CN"];

function withStored(patch: Record<string, unknown>): HomepageSettings {
  const base = resetHomepageSettings() as unknown as Record<string, unknown>;
  const legacy = { ...base, ...patch };
  if (!("meta" in patch)) delete legacy.meta;
  if (!("cta" in patch)) delete legacy.cta;
  replaceHomepageSettingsCache(legacy as unknown as HomepageSettings);
  return getHomepageSettings();
}

describe("homepage meta + cta defaults", () => {
  it("match messages for all locales (legacy doc without the fields)", () => {
    const s = withStored({});
    for (const l of LOCALES) {
      expect(s.meta.title[l]).toBe(META[l].title);
      expect(s.meta.description[l]).toBe(META[l].description);
      expect(s.cta.title[l]).toBe(CTA[l].title);
      expect(s.cta.description[l]).toBe(CTA[l].description);
      expect(s.cta.buttonLabel[l]).toBe(CTA[l].button);
    }
    expect(s.cta.href).toBe("/contact");
    expect(s.cta.image).toBe("/assets/homepage/cta-flowers-field.jpg");
  });

  it("fills blank locales, keeps stored ones, sanitizes href and image", () => {
    const s = withStored({
      meta: { title: { en: "T", "pt-BR": "  " } },
      cta: { title: { "pt-BR": "Novo" }, href: "javascript:alert(1)", image: "https://evil.example/x.png" },
    });
    expect(s.meta.title.en).toBe("T");
    expect(s.meta.title["pt-BR"]).toBe(metaPt.title);
    expect(s.cta.title["pt-BR"]).toBe("Novo");
    expect(s.cta.title.en).toBe(ctaEn.title);
    expect(s.cta.href).toBe("/contact");
    expect(s.cta.image).toBe("/assets/homepage/cta-flowers-field.jpg");
  });

  it("accepts internal and https hrefs only", () => {
    expect(withStored({ cta: { href: "/about" } }).cta.href).toBe("/about");
    expect(withStored({ cta: { href: "https://example.com/x" } }).cta.href).toBe("https://example.com/x");
    expect(withStored({ cta: { href: "contact" } }).cta.href).toBe("/contact");
    expect(withStored({ cta: { href: "//evil.com" } }).cta.href).toBe("/contact");
  });
});
