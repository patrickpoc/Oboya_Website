import { describe, expect, it } from "vitest";
import {
  computeVolumeM3,
  isLogisticsEmpty,
  logisticsFromCells,
  logisticsToCells,
  mergeLogistics,
  normalizeLogistics,
  validateLogistics,
} from "@/lib/shop/product-logistics";

describe("normalizeLogistics", () => {
  it("keeps valid values, drops invalid and empty tiers", () => {
    const out = normalizeLogistics({
      unit: { lengthCm: "30", widthCm: -1, heightCm: "x", netWeightKg: 1.5 },
      case: { unitsPerCase: 12.7 },
      pallet: { palletType: "  PBR ", stackable: true, casesPerPallet: 0 },
      hsCode: " 3917.40.00 ",
      countryOfOrigin: "br",
      junk: 1,
    });
    expect(out).toEqual({
      unit: { lengthCm: 30, netWeightKg: 1.5 },
      case: { unitsPerCase: 12 },
      pallet: { palletType: "PBR", stackable: true },
      hsCode: "3917.40.00",
      countryOfOrigin: "BR",
    });
  });
  it("is empty for garbage", () => {
    expect(isLogisticsEmpty(null)).toBe(true);
    expect(isLogisticsEmpty([])).toBe(true);
    expect(isLogisticsEmpty({ unit: {} })).toBe(true);
  });
});

describe("computeVolumeM3", () => {
  it("derives m3 from cm and needs all three sides", () => {
    expect(computeVolumeM3({ lengthCm: 100, widthCm: 100, heightCm: 100 })).toBe(1);
    expect(computeVolumeM3({ lengthCm: 30, widthCm: 20, heightCm: 10 })).toBe(0.006);
    expect(computeVolumeM3({ lengthCm: 30, widthCm: 20 })).toBeNull();
  });
});

describe("validateLogistics", () => {
  it("accepts empty and valid input", () => {
    expect(validateLogistics(undefined)).toBeNull();
    expect(validateLogistics({})).toBeNull();
    expect(validateLogistics({ unit: { lengthCm: 10, grossWeightKg: 2, netWeightKg: 1 }, hsCode: "3917", countryOfOrigin: "BR" })).toBeNull();
  });
  it.each([
    [{ unit: { lengthCm: -1 } }],
    [{ unit: { lengthCm: 10001 } }],
    [{ unit: { grossWeightKg: "abc" } }],
    [{ case: { grossWeightKg: 1, netWeightKg: 2 } }],
    [{ case: { unitsPerCase: 1.5 } }],
    [{ pallet: { casesPerPallet: 0 } }],
    [{ pallet: { stackable: "maybe" } }],
    [{ pallet: { palletType: "x".repeat(61) } }],
    [{ hsCode: "12" }],
    [{ countryOfOrigin: "BRA" }],
    ["text"],
  ])("rejects %j", (value) => {
    expect(validateLogistics(value)).toEqual(expect.any(String));
  });
});

describe("spreadsheet cells", () => {
  it("round-trips and accepts comma decimals", () => {
    const raw = logisticsFromCells({
      unit_length_cm: "30,5",
      unit_gross_kg: "1.2",
      units_per_case: "12",
      pallet_stackable: "no",
      hs_code: "3917.40.00",
      origin_iso: "br",
      unit_width_cm: "",
    });
    expect(validateLogistics(raw)).toBeNull();
    const norm = normalizeLogistics(raw);
    expect(norm.unit).toEqual({ lengthCm: 30.5, grossWeightKg: 1.2 });
    expect(norm.pallet?.stackable).toBe(false);
    expect(logisticsToCells(norm)).toMatchObject({
      unit_length_cm: "30.5",
      units_per_case: "12",
      pallet_stackable: "no",
      origin_iso: "BR",
    });
    expect(logisticsFromCells({})).toEqual({});
  });
  it("flags an invalid yes/no cell", () => {
    expect(validateLogistics(logisticsFromCells({ pallet_stackable: "maybe" }))).toMatch(/stackable/);
  });
  it("merges per tier over current values", () => {
    const merged = mergeLogistics({ unit: { lengthCm: 1, widthCm: 2 }, hsCode: "3917" }, { unit: { widthCm: 5 }, case: { unitsPerCase: 4 } });
    expect(merged).toEqual({ unit: { lengthCm: 1, widthCm: 5 }, case: { unitsPerCase: 4 }, hsCode: "3917" });
  });
});
