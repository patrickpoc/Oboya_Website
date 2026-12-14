import { describe, expect, it } from "vitest";
import {
  formatDimensions,
  getCardLogisticsCounts,
  getLogisticsRows,
  getStockBadgeKey,
  isAvailableInCountry,
  prioritizePackagingSpecs,
  resolveLogistics,
} from "@/lib/shop/logistics-display";

describe("logistics display", () => {
  it("merges variant overrides over the product", () => {
    const l = resolveLogistics(
      { logistics: { case: { unitsPerCase: 240 }, pallet: { casesPerPallet: 30 } } },
      { logistics: { case: { unitsPerCase: 120 } } }
    );
    expect(l.case?.unitsPerCase).toBe(120);
    expect(l.pallet?.casesPerPallet).toBe(30);
  });

  it("formats dimensions only when complete", () => {
    expect(formatDimensions({ lengthCm: 40, widthCm: 30.5, heightCm: 25 }, "en")).toBe("40 × 30.5 × 25 cm");
    expect(formatDimensions({ lengthCm: 40, widthCm: 30 }, "en")).toBeNull();
  });

  it("builds rows only for filled values", () => {
    expect(getLogisticsRows({}, "en")).toEqual([]);
    const rows = getLogisticsRows(
      { case: { unitsPerCase: 1200, lengthCm: 100, widthCm: 100, heightCm: 100, grossWeightKg: 12.5 }, countryOfOrigin: "br" },
      "en"
    );
    expect(rows.map((r) => r.id)).toEqual(["unitsPerCase", "caseSize", "caseWeight", "caseVolume", "origin"]);
    expect(rows[0].value).toBe("1,200");
    expect(rows[2].value).toBe("12.5 kg");
    expect(rows[3].value).toBe("1 m³");
    expect(rows[4].value).toBe("Brazil");
  });

  it("returns card counts", () => {
    expect(getCardLogisticsCounts({ case: { unitsPerCase: 240 } })).toEqual({ unitsPerCase: 240, casesPerPallet: undefined });
  });

  it("moves packaging specs to the top", () => {
    const specs = [
      { label: "Color", value: "Black" },
      { label: "Units per pallet", value: "4800" },
      { label: "Peso", value: "2 kg" },
      { label: "包装", value: "箱" },
    ];
    const out = prioritizePackagingSpecs(specs);
    expect(out.highlighted).toBe(3);
    expect(out.specs[3].label).toBe("Color");
    expect(prioritizePackagingSpecs([{ label: "Color", value: "x" }]).highlighted).toBe(0);
  });

  it("maps stock status and hides unknown / quote", () => {
    expect(getStockBadgeKey("in_stock", false)).toBeNull();
    expect(getStockBadgeKey("limited", false)).toBe("limitedStock");
    expect(getStockBadgeKey("in_stock", true)).toBeNull();
    expect(getStockBadgeKey(undefined, false)).toBeNull();
  });

  it("checks market availability", () => {
    const p = { availability: { BR: true, US: false } };
    expect(isAvailableInCountry(p, "BR")).toBe(true);
    expect(isAvailableInCountry(p, "US")).toBe(false);
    expect(isAvailableInCountry(p, "all")).toBeNull();
    expect(isAvailableInCountry(p, null)).toBeNull();
  });
});
