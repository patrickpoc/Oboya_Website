import { describe, expect, it } from "vitest";
import {
  DEFAULT_OBOYA_TERRA_SETTINGS as D,
  OBOYA_TERRA_MAX_WHY_ITEMS,
  localizeOboyaTerraPage,
  normalizeOboyaTerraSettings,
} from "@/lib/cms/repositories/oboya-terra-repository";
import type { CmsLocale } from "@/lib/cms/types";
import en from "../../../../messages/en/oboyaTerraPage.json";
import ptBR from "../../../../messages/pt-BR/oboyaTerraPage.json";
import es from "../../../../messages/es/oboyaTerraPage.json";
import zhCN from "../../../../messages/zh-CN/oboyaTerraPage.json";

const MSGS: Record<CmsLocale, typeof en> = { en, "pt-BR": ptBR, es, "zh-CN": zhCN };
const LOCALES: CmsLocale[] = ["en", "pt-BR", "es", "zh-CN"];

describe("oboya terra page copy defaults", () => {
  it("match messages for every locale", () => {
    const s = normalizeOboyaTerraSettings(undefined);
    expect(s.why.items).toHaveLength(4);
    expect(s.hero.image).toBe("/assets/innovation/oboya-terra.jpg");
    expect(s.cta.href).toBe("/contact#contact-form");
    for (const l of LOCALES) {
      const m = MSGS[l];
      const c = localizeOboyaTerraPage(s, l);
      expect(c.metaTitle).toBe(m.metaTitle);
      expect(c.metaDescription).toBe(m.heroBody.split("\n\n")[1]);
      expect(c.hero.title).toBe(m.heroTitle);
      expect(c.hero.body).toBe(m.heroBody);
      expect(c.explore).toEqual(m.explore);
      expect(c.why.title).toBe(m.why.title);
      c.why.items.forEach((it, i) => {
        expect(it).toMatchObject(m.why.items[i]);
        expect(it.image).toBe("/assets/homepage/capabilities-partnerships.jpg");
      });
      expect(c.cta).toMatchObject({ title: m.cta.title, body: m.cta.body, button: m.cta.button });
    }
  });
});

describe("normalizeOboyaTerraSettings (page copy)", () => {
  it("fills blank locales, keeps edits, sanitizes images and href", () => {
    const s = normalizeOboyaTerraSettings({
      hero: { title: { en: "X", es: "  " }, image: "https://evil.example/x.png" },
      cta: { href: "javascript:alert(1)", image: "nope" },
    });
    expect(s.hero.title.en).toBe("X");
    expect(s.hero.title.es).toBe(D.hero.title.es);
    expect(s.hero.image).toBe(D.hero.image);
    expect(s.cta.href).toBe("/contact#contact-form");
    expect(s.cta.image).toBe(D.cta.image);
    expect(normalizeOboyaTerraSettings({ cta: { href: "contact" } }).cta.href).toBe("/contact#contact-form");
    expect(normalizeOboyaTerraSettings({ cta: { href: "/about" } }).cta.href).toBe("/about");
  });

  it("keeps 1 to 6 why items, adding and removing", () => {
    const one = normalizeOboyaTerraSettings({ why: { items: [{ id: "a", title: { en: "A" } }] } });
    expect(one.why.items).toHaveLength(1);
    expect(one.why.items[0].title.en).toBe("A");
    expect(one.why.items[0].title["pt-BR"]).toBe("A");
    const byId = normalizeOboyaTerraSettings({ why: { items: [{ id: "why-3", title: { en: "Mine", "pt-BR": " " } }] } });
    expect(byId.why.items[0].title["pt-BR"]).toBe(D.why.items[2].title["pt-BR"]);
    expect(byId.why.items[0].body.es).toBe(D.why.items[2].body.es);
    const many = normalizeOboyaTerraSettings({ why: { items: Array.from({ length: 9 }, (_, i) => ({ title: { en: `T${i}` } })) } });
    expect(many.why.items).toHaveLength(OBOYA_TERRA_MAX_WHY_ITEMS);
    expect(new Set(many.why.items.map((i) => i.id)).size).toBe(OBOYA_TERRA_MAX_WHY_ITEMS);
    expect(normalizeOboyaTerraSettings({ why: { items: [] } }).why.items).toHaveLength(4);
    // items with a blank title in every locale are dropped
    const kept = normalizeOboyaTerraSettings({ why: { items: [{ id: "x", title: { en: " " } }, { id: "y", title: { es: "Y" } }] } });
    expect(kept.why.items.map((i) => i.id)).toEqual(["y"]);
    expect(kept.why.items[0].title.en).toBe("");
  });
});
