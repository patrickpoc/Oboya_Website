import { describe, expect, it } from "vitest";
import {
  invalidOpeningOptions,
  isValidOptionId,
  jsonLdEmploymentType,
  normalizeCareersOptions,
  optionLabel,
  removedOptionsInUse,
  toOptionId,
  usedOptionValues,
} from "../options";

describe("careers managed options", () => {
  it("seeds current lists with legacy values hidden and all filters on", () => {
    const o = normalizeCareersOptions(undefined);
    expect(o.lists.employmentType.filter((i) => !i.hidden).map((i) => i.id)).toEqual(["full_time", "freelance"]);
    expect(o.lists.seniority.filter((i) => !i.hidden).map((i) => i.id)).toEqual([
      "junior", "specialist", "senior", "manager", "director",
    ]);
    expect(o.lists.seniority.find((i) => i.id === "mid")?.hidden).toBe(true);
    expect(o.lists.country.map((i) => i.id)).toContain("BR");
    expect(o.lists.department).toHaveLength(4);
    expect(Object.values(o.filters).every(Boolean)).toBe(true);
  });

  it("normalizes ids, drops invalid/duplicate/unlabeled items, keeps order and filter toggles", () => {
    const o = normalizeCareersOptions({
      lists: {
        country: [{ id: "br" }, { id: "BRA" }, { id: "BR" }, { id: "us", hidden: true }],
        department: [
          { id: "Research & Dev", label: { en: " R&D ", fr: "x" } },
          { id: "no_label", label: { en: "" } },
          { id: "research_dev", label: { en: "dup" } },
        ],
      },
      filters: { department: false },
    });
    expect(o.lists.country).toEqual([
      { id: "BR", label: { en: "", "pt-BR": "", es: "", "zh-CN": "" }, hidden: false },
      { id: "US", label: { en: "", "pt-BR": "", es: "", "zh-CN": "" }, hidden: true },
    ]);
    expect(o.lists.department.map((i) => [i.id, i.label.en])).toEqual([["research_dev", "R&D"]]);
    expect(o.filters).toEqual({ country: true, department: false, employmentType: true, seniority: true });
    // Missing lists fall back to defaults.
    expect(o.lists.seniority[0].id).toBe("junior");
  });

  it("validates ids", () => {
    expect(isValidOptionId("country", "BR")).toBe(true);
    expect(isValidOptionId("country", "br")).toBe(false);
    expect(isValidOptionId("seniority", "staff_engineer")).toBe(true);
    expect(isValidOptionId("seniority", "Staff")).toBe(false);
    expect(toOptionId("employmentType", "Part-time (São Paulo)")).toBe("part_time_sao_paulo");
    expect(toOptionId("country", "Brazil")).toBe("");
  });

  it("blocks deleting values used by openings", () => {
    const used = usedOptionValues([{ seniority: "mid", countryCode: "BR" }, { department: "finance" }]);
    const next = normalizeCareersOptions({
      lists: { seniority: [{ id: "junior", label: { en: "Junior" } }], country: [{ id: "BR" }] },
    });
    expect(removedOptionsInUse(next, used)).toEqual([{ list: "seniority", id: "mid" }]);
  });

  it("validates opening values against the managed lists (hidden ok, stored legacy kept)", () => {
    const o = normalizeCareersOptions({});
    expect(invalidOpeningOptions(o, { employmentType: "part_time", seniority: "junior" })).toEqual([]);
    expect(invalidOpeningOptions(o, { employmentType: "gig", department: "Sales", countryCode: "FR" })).toEqual([
      "country", "department", "employmentType",
    ]);
    expect(invalidOpeningOptions(o, { department: "Sales" }, { department: "Sales" })).toEqual([]);
  });

  it("localizes labels with fallbacks and maps JSON-LD employment types", () => {
    const item = { id: "x", label: { en: "Ex", "pt-BR": "", es: "Ej", "zh-CN": "" }, hidden: false };
    expect(optionLabel(item, "es")).toBe("Ej");
    expect(optionLabel(item, "pt-BR")).toBe("Ex");
    expect(optionLabel({ ...item, label: { en: "", "pt-BR": "", es: "", "zh-CN": "" } }, "es", "Brasil")).toBe("Brasil");
    expect(jsonLdEmploymentType("full_time")).toBe("FULL_TIME");
    expect(jsonLdEmploymentType("freelance")).toBe("CONTRACTOR");
    expect(jsonLdEmploymentType("custom_thing")).toBe("OTHER");
  });
});
