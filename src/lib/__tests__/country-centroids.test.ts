import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { getFlagCountryCodes } from "@/components/admin/country-flag-codes";
import { COUNTRY_CENTROIDS, defaultMapPosition } from "../country-centroids";
import { MAP_VIEWBOX } from "../map-locations";

describe("country centroids", () => {
  it("covers every code the picker offers, inside the viewBox", () => {
    // XA/XC/XO are unidentified flags; they intentionally fall back to the map centre.
    for (const code of getFlagCountryCodes().filter((c) => !["XA", "XC", "XO"].includes(c))) {
      expect(COUNTRY_CENTROIDS[code], code).toBeDefined();
      const p = defaultMapPosition(code)!;
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(MAP_VIEWBOX.width);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(MAP_VIEWBOX.height);
    }
  });

  it("projects the hand-placed seed locations within tolerance", () => {
    const seed = JSON.parse(readFileSync("data/map-locations.json", "utf-8"));
    const errs = seed.locations
      .map((l: { flag: string; x: number; y: number }) => {
        const p = defaultMapPosition(l.flag);
        return p ? Math.hypot(p.x - l.x, p.y - l.y) : NaN;
      })
      .filter((e: number) => !Number.isNaN(e))
      .sort((a: number, b: number) => a - b);
    expect(errs.length).toBeGreaterThan(15);
    expect(errs[Math.floor(errs.length / 2)]).toBeLessThan(30);
  });
});
