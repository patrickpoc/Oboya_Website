import { describe, expect, it } from "vitest";
import {
  getCaseStudies,
  normalizeCaseStudy,
  normalizeResultBullets,
  saveCaseStudy,
  type CmsCaseStudy,
} from "@/lib/cms/repositories/case-studies-repository";
import { planBulletUpdates } from "../../../../scripts/case-study-bullets-plan.mjs";

const loc = (en: string, o: Partial<Record<string, string>> = {}) => ({ en, "pt-BR": "", es: "", "zh-CN": "", ...o });

describe("case study resultBullets", () => {
  it("defaults to [] for legacy studies and seeds", () => {
    const legacy = { ...getCaseStudies()[0], resultBullets: undefined } as unknown as CmsCaseStudy;
    expect(normalizeCaseStudy(legacy).resultBullets).toEqual([]);
    expect(getCaseStudies()[0].resultBullets).toEqual([]);
  });

  it("trims, caps length and count, drops blank items", () => {
    const raw = [loc("  hi  "), loc("   "), loc("x".repeat(200)), ...Array.from({ length: 8 }, (_, i) => loc(`b${i}`))];
    const out = normalizeResultBullets(raw);
    expect(out).toHaveLength(6);
    expect(out[0].en).toBe("hi");
    expect(out[1].en).toHaveLength(160);
  });

  it("keeps an item filled only in one locale and survives save", () => {
    const s = { ...getCaseStudies()[0], resultBullets: [loc("", { es: "Hola" })] };
    expect(saveCaseStudy(s).resultBullets[0].es).toBe("Hola");
  });
});

describe("seed script plan", () => {
  const studies = [
    { id: "a", slug: "sa", title: "T", resultBullets: [] },
    { id: "b", slug: "sb", resultBullets: [loc("one")] },
  ];
  const map = { sa: { en: ["One", " Two "], es: ["Uno"] }, b: { en: ["one"] }, zz: { en: ["x"] }, a2: {} };

  it("updates only resultBullets, matches by id or slug, reports others", () => {
    const { next, rows } = planBulletUpdates(studies, map);
    expect(rows.map((r) => r.action)).toEqual(["update", "unchanged", "not-found", "not-found"]);
    expect(next[0]).toMatchObject({ id: "a", title: "T" });
    expect(next[0].resultBullets).toEqual([loc("One", { es: "Uno" }), loc("Two")]);
    expect(next[1]).toBe(studies[1]);
  });

  it("is idempotent", () => {
    const first = planBulletUpdates(studies, map).next;
    expect(planBulletUpdates(first, map).rows[0].action).toBe("unchanged");
  });

  it("reports too long or too many bullets as invalid", () => {
    const { rows, next } = planBulletUpdates(studies, {
      sa: { en: ["x".repeat(161)] },
      b: { es: ["1", "2", "3", "4", "5", "6", "7"] },
    });
    expect(rows.map((r) => r.action)).toEqual(["invalid", "invalid"]);
    expect(rows[0].note).toContain("161 chars");
    expect(rows[1].note).toContain("7 bullets");
    expect(next[0]).toBe(studies[0]);
  });
});
