import { describe, expect, it } from "vitest";
import { countries } from "country-flag-icons";
import { getFlagCountryCodes } from "../country-flag-codes";

describe("getFlagCountryCodes", () => {
  const codes = getFlagCountryCodes();
  it("is derived from the package and large", () => {
    expect(codes.length).toBeGreaterThan(240);
    expect(codes.length).toBeLessThanOrEqual(countries.length);
  });
  it("includes known flags and no duplicates", () => {
    for (const c of ["GB", "HK", "XK"]) expect(codes).toContain(c);
    expect(new Set(codes).size).toBe(codes.length);
  });
});
