import { describe, expect, it } from "vitest";
import { defaultSettings } from "@/lib/cms/repositories/about-page/defaults";
import { normalizeAboutPageSettings } from "@/lib/cms/repositories/about-page/settings";
import { getAboutRenderOrder, normalizeSectionOrder } from "@/lib/cms/repositories/about-page/order";
import {
  sanitizeAboutLink,
  sanitizeAboutPageSettings,
} from "@/lib/cms/repositories/about-page/sanitize";
import messagesEn from "../../../../../../messages/en/aboutPage.json";
import messagesPt from "../../../../../../messages/pt-BR/aboutPage.json";
import messagesEs from "../../../../../../messages/es/aboutPage.json";
import messagesZh from "../../../../../../messages/zh-CN/aboutPage.json";

describe("about extended model", () => {
  it("defaults match the current hard-coded / messages content", () => {
    const d = defaultSettings();
    expect(d.mission.eyebrow).toEqual({
      en: messagesEn.purpose.eyebrow,
      "pt-BR": messagesPt.purpose.eyebrow,
      es: messagesEs.purpose.eyebrow,
      "zh-CN": messagesZh.purpose.eyebrow,
    });
    expect(d.labels.cultureCtaLabel.en).toBe("Learn more");
    expect(d.labels.cultureCtaHref).toBe("/solutions");
    expect(d.labels.impactPendingValue).toBe("XX");
    expect(d.culture.fallbackImage.src).toBe("/assets/about/institutional.png");
    expect(getAboutRenderOrder(d)).toEqual([
      "institutionalImage", "callout", "culture", "impact", "presence", "mission", "vision", "values",
    ]);
  });

  it("stored docs without the new fields fall back to defaults", () => {
    const d = defaultSettings();
    const old = JSON.parse(JSON.stringify(d));
    delete old.sectionOrder;
    delete old.labels;
    delete old.sections.presence;
    delete old.culture.fallbackImage;
    delete old.mission.eyebrow;
    const out = normalizeAboutPageSettings(old);
    expect(out.sectionOrder).toEqual(d.sectionOrder);
    expect(out.labels).toEqual(d.labels);
    expect(out.sections.presence.enabled).toBe(true);
    expect(out.culture.fallbackImage).toEqual(d.culture.fallbackImage);
    expect(out.mission.eyebrow).toEqual(d.mission.eyebrow);
  });

  it("keeps an explicitly emptied mission eyebrow", () => {
    const d = defaultSettings();
    d.mission.eyebrow = { en: "", "pt-BR": "", es: "", "zh-CN": "" };
    expect(normalizeAboutPageSettings(d).mission.eyebrow?.en).toBe("");
  });

  it("normalizes section order", () => {
    expect(normalizeSectionOrder(["values", "x", "values", "callout"]).slice(0, 2)).toEqual(["values", "callout"]);
    expect(normalizeSectionOrder(["values"])).toHaveLength(8);
    const d = defaultSettings();
    d.sections.culture.enabled = false;
    expect(getAboutRenderOrder(d)).not.toContain("culture");
  });

  it("validates links", () => {
    expect(sanitizeAboutLink("/solutions")).toBe("/solutions");
    expect(sanitizeAboutLink("https://example.com/a")).toBe("https://example.com/a");
    expect(sanitizeAboutLink("javascript:alert(1)")).toBe("");
    expect(sanitizeAboutLink("//evil.com")).toBe("");
    expect(sanitizeAboutLink("http://example.com")).toBe("");
  });

  it("sanitizes on write: plain text, links, images; keeps default images", () => {
    const d = defaultSettings();
    d.hero.title.en = "Hi <script>x</script><b>there</b>";
    d.culture.items[0].ctaHref = "javascript:alert(1)";
    d.culture.items[0].image = "https://evil.example/x.jpg";
    const out = sanitizeAboutPageSettings(d);
    expect(out.hero.title.en).toBe("Hi xthere");
    expect(out.culture.items[0].ctaHref).toBe("");
    expect(out.culture.items[0].image).toBe("");
    expect(out.mission.images[1].src).toBe(d.mission.images[1].src);
    expect(out.values.items[0].image.src).toBe(d.values.items[0].image.src);
  });
});
