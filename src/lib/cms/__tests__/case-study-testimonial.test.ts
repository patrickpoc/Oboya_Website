import { describe, expect, it } from "vitest";
import {
  getCaseStudies,
  normalizeCaseStudy,
  replaceCaseStudiesCache,
  saveCaseStudy,
  type CmsCaseStudy,
} from "@/lib/cms/repositories/case-studies-repository";

const legacy = () => {
  const base = getCaseStudies()[0];
  return {
    ...base,
    testimonial: { quote: base.testimonial.quote, author: "Ana", company: "Acme" },
  } as unknown as CmsCaseStudy;
};

describe("case study testimonial attribution", () => {
  it("expands legacy plain strings to every locale", () => {
    const n = normalizeCaseStudy(legacy());
    expect(n.testimonial.author).toEqual({ en: "Ana", "pt-BR": "Ana", es: "Ana", "zh-CN": "Ana" });
    expect(n.testimonial.company.es).toBe("Acme");
  });

  it("round-trips per-locale values through cache and save", () => {
    const s = legacy();
    s.testimonial.author = { en: "A", "pt-BR": "B", es: "C", "zh-CN": "D" } as never;
    const saved = saveCaseStudy(s);
    expect(saved.testimonial.author["zh-CN"]).toBe("D");
    replaceCaseStudiesCache([legacy()]);
    expect(getCaseStudies()[0].testimonial.author.en).toBe("Ana");
  });
});
