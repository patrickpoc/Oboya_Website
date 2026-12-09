import { describe, expect, it } from "vitest";
import { buildE164, splitE164 } from "../phone";
import { searchCountries } from "../search";

describe("E.164 build/split", () => {
  it("builds from dial + national, dropping formatting and trunk zero", () => {
    expect(buildE164("+55", "(11) 98765-4321")).toBe("+5511987654321");
    expect(buildE164("+44", "07911 123456")).toBe("+447911123456");
    expect(buildE164("+55", "")).toBe("");
  });
  it("splits by longest calling code", () => {
    expect(splitE164("+5511987654321")).toEqual({ country: "BR", dial: "+55", national: "11987654321" });
    expect(splitE164("+351912345678")).toMatchObject({ country: "PT", national: "912345678" });
    expect(splitE164("+14155550100")).toMatchObject({ country: "US", dial: "+1" });
  });
  it("prefers the given country on shared codes and treats bare numbers as national", () => {
    expect(splitE164("+14165550100", "CA")?.country).toBe("CA");
    expect(splitE164("11987654321", "BR")).toEqual({ country: "BR", dial: "+55", national: "11987654321" });
    expect(splitE164("11987654321")).toBeNull();
    expect(splitE164("+0123")).toBeNull();
  });
});

const L = [
  { code: "BR", name: "Brasil", alt: "Brazil", dial: "+55" },
  { code: "PT", name: "Portugal", dial: "+351" },
  { code: "US", name: "Estados Unidos", alt: "United States", dial: "+1" },
  { code: "CL", name: "Chile", dial: "+56" },
];
describe("searchCountries", () => {
  it("matches localized name, English name, ISO code", () => {
    expect(searchCountries(L, "bras").map((c) => c.code)).toEqual(["BR"]);
    expect(searchCountries(L, "united")[0].code).toBe("US");
    expect(searchCountries(L, "pt")[0].code).toBe("PT");
    expect(searchCountries(L, "ESTADOS")[0].code).toBe("US");
  });
  it("matches calling codes with or without +, exact first", () => {
    expect(searchCountries(L, "+55").map((c) => c.code)).toEqual(["BR"]);
    expect(searchCountries(L, "5").map((c) => c.code)).toEqual(["BR", "CL"]);
    expect(searchCountries(L, "1")[0].code).toBe("US");
  });
  it("returns everything for an empty query and nothing for no match", () => {
    expect(searchCountries(L, " ")).toHaveLength(4);
    expect(searchCountries(L, "zzz")).toEqual([]);
  });
});
