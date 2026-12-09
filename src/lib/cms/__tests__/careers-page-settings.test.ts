import { describe, expect, it } from "vitest";
import {
  CAREERS_PAGE_TEXT_KEYS,
  normalizeCareersPageSettings,
} from "@/lib/cms/repositories/careers-page-repository";
import { CAREERS_PAGE_GROUP_KEYS } from "@/lib/cms/repositories/careers-page-groups";

describe("normalizeCareersPageSettings", () => {
  it("seeds defaults identical to the current copy", () => {
    const s = normalizeCareersPageSettings(undefined);
    for (const key of CAREERS_PAGE_TEXT_KEYS) {
      expect(Object.keys(s[key]).sort()).toEqual(["en", "es", "pt-BR", "zh-CN"]);
    }
    expect(s.introEyebrow.en).toBe("Grow With Us");
    expect(s.whyTitle.en).toBe("Why work with Oboya Horticulture.");
    expect(s.boardTitle.en).toBe("Open positions");
    expect(s.emptyCountryTitle.en).toBe("No open roles in {country} right now");
    expect(s.thanksTitle.en).toBe("Thank you for applying!");
    expect(s.benefits).toHaveLength(4);
    expect(s.benefits[0].title.en).toBe("Global Opportunities");
    expect(s.processSteps.map((i) => i.title.en)).toEqual(["Apply", "Review", "Conversations", "Offer"]);
    expect(s.thanksSteps).toHaveLength(3);
    expect(s.photoUrl).toBe("/assets/work/team.jpg");
    expect(Object.values(s.filtersEnabled).every(Boolean)).toBe(true);
    expect(s.optionLabels.employmentType.full_time.en).toBe("Full-time");
    expect(s.optionLabels.seniority.mid.en).toBe("Mid-level");
    expect(s.optionLabels.salary["30to60k"].en).toBe("30k – 60k");
  });

  it("fills blank locales, caps length, keeps lists and toggles", () => {
    const s = normalizeCareersPageSettings({
      introTitle: { en: "Custom", es: "  " },
      whyP1: { en: "x".repeat(3000) },
      benefits: [{ id: "a", title: { en: "T" } }, { id: "a" }, null],
      filtersEnabled: { department: false, city: false },
      photoUrl: "https://evil.example/x.jpg",
      optionLabels: { seniority: { mid: { en: "Middle" }, bogus: { en: "x" } } },
    });
    expect(s.introTitle.en).toBe("Custom");
    expect(s.introTitle.es).toContain("Detrás de cada");
    expect(s.whyP1.en).toHaveLength(2000);
    expect(s.benefits).toHaveLength(1);
    expect(s.benefits[0].title.en).toBe("T");
    expect(s.filtersEnabled.department).toBe(false);
    expect(s.filtersEnabled).not.toHaveProperty("city");
    expect(s.filtersEnabled.country).toBe(true);
    expect(s.photoUrl).toBe("/assets/work/team.jpg");
    expect(s.optionLabels.seniority.mid.en).toBe("Middle");
    expect(s.optionLabels.seniority).not.toHaveProperty("bogus");
  });

  it("assigns every text key to exactly one admin section", () => {
    const all = Object.values(CAREERS_PAGE_GROUP_KEYS).flat();
    expect(all.sort()).toEqual([...CAREERS_PAGE_TEXT_KEYS].sort());
  });
});
