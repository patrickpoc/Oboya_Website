import { describe, expect, it, vi } from "vitest";
import {
  CONTACT_PAGE_TEXT_KEYS,
  normalizeContactPageSettings,
} from "@/lib/cms/repositories/contact-page-repository";
import { CONTACT_PAGE_GROUP_KEYS } from "@/lib/cms/repositories/contact-page-groups";
import { assertTeamRegions } from "@/lib/cms/server/contact-page.server";
import en from "../../../../messages/en/contact.json";
import ptBR from "../../../../messages/pt-BR/contact.json";
import es from "../../../../messages/es/contact.json";
import zh from "../../../../messages/zh-CN/contact.json";

vi.mock("server-only", () => ({}));

describe("normalizeContactPageSettings", () => {
  it("seeds defaults identical to the current copy", () => {
    const s = normalizeContactPageSettings(undefined);
    for (const key of CONTACT_PAGE_TEXT_KEYS) {
      expect(Object.keys(s[key]).sort()).toEqual(["en", "es", "pt-BR", "zh-CN"]);
    }
    expect(s.introEyebrow.en).toBe("Let's Find the Right Solution");
    expect(s.submit.en).toBe("Send Message");
    expect(s.teamTitle.en).toBe("Regional Support");
    expect(s.teamAll.en).toBe("All regions");
    expect(s.heroTitle.en).toBe("Contact Us");
    expect(s.metaDescription.en).toBe("Contact Us | Oboya Horticulture");
    expect(s.introImage).toBe("/assets/homepage/capabilities-partnerships.jpg");
    expect(s.filters.map((f) => f.id)).toEqual(["north-america", "latin-america", "europe", "africa", "asia"]);
    expect(s.filters[2].label.es).toBe("Europa");
    expect(s.filters.every((f) => f.enabled)).toBe(true);
  });

  it("matches messages/*/contact.json for every locale", () => {
    const s = normalizeContactPageSettings({});
    const msgs = { en, "pt-BR": ptBR, es, "zh-CN": zh };
    for (const [loc, m] of Object.entries(msgs)) {
      const l = loc as "en";
      expect(s.field1[l]).toBe(m.field1);
      expect(s.introBody[l]).toBe(m.intro.body);
      expect(s.sentAgain[l]).toBe(m.sent.again);
      expect(s.thanksClose[l]).toBe(m.thanks.close);
      expect(s.teamAll[l]).toBe(m.team.all);
      expect(s.filters[0].label[l]).toBe(m.team.regions["north-america"]);
    }
  });

  it("puts every text key in exactly one group", () => {
    const all = Object.values(CONTACT_PAGE_GROUP_KEYS).flat();
    expect([...all].sort()).toEqual([...CONTACT_PAGE_TEXT_KEYS].sort());
  });

  it("fills blanks, caps length, and normalizes filters", () => {
    const s = normalizeContactPageSettings({
      introTitle: { en: "Custom", es: "  " },
      introBody: { en: "x".repeat(3000) },
      introImage: "https://evil.example/x.jpg",
      filters: [
        { id: "Europe", label: { en: "EU" }, enabled: false },
        { id: "europe", label: { en: "dup" } },
        { id: "bad id!", label: { en: "x" } },
        { id: "oceania", label: { en: "Oceania" } },
        null,
      ],
    });
    expect(s.introTitle.en).toBe("Custom");
    expect(s.introTitle.es).toContain("Cuéntenos");
    expect(s.introBody.en).toHaveLength(2000);
    expect(s.introImage).toBe("/assets/homepage/capabilities-partnerships.jpg");
    expect(s.filters.map((f) => [f.id, f.enabled])).toEqual([["europe", false], ["oceania", true]]);
    expect(s.filters[0].label.en).toBe("EU");
    expect(s.filters[0].label.es).toBe("Europa");
    expect(s.filters[1].label["pt-BR"]).toBe("Oceania");
  });

  it("resolves the view with all region ids and enabled tabs only", async () => {
    const { resolveContactView } = await import("@/lib/cms/server/contact-page-view.server");
    const s = normalizeContactPageSettings({ filters: [{ id: "asia", enabled: false, label: { en: "Asia" } }, { id: "europe", label: { en: "EU" } }] });
    const v = resolveContactView(s, "es");
    expect(v.regionIds).toEqual(["asia", "europe"]);
    expect(v.filters).toEqual([{ id: "europe", label: "Europa" }]);
  });

  it("allows removing all filters and ignores a non-array", () => {
    expect(normalizeContactPageSettings({ filters: [] }).filters).toEqual([]);
    expect(normalizeContactPageSettings({ filters: "x" }).filters).toHaveLength(5);
  });

  it("blocks removing a filter that still has people", () => {
    const team = [{ name: "A", region: "asia" }] as never;
    expect(() => assertTeamRegions(team, ["europe"])).toThrow(/A \(asia\)/);
    expect(() => assertTeamRegions(team, ["asia"])).not.toThrow();
  });
});
