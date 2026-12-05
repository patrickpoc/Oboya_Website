import { describe, expect, it } from "vitest";
import { splitPrice } from "@/lib/shop/price-display";

describe("splitPrice", () => {
  it("splits USD with thousands", () => {
    expect(splitPrice("$1,234.50")).toEqual({ integer: "$1,234", decimals: ".50", suffix: "" });
  });
  it("splits three decimals", () => {
    expect(splitPrice("$2.876")).toEqual({ integer: "$2", decimals: ".876", suffix: "" });
  });
  it("keeps a trailing currency symbol", () => {
    expect(splitPrice("1.234,56 €")).toEqual({ integer: "1.234", decimals: ",56", suffix: " €" });
  });
  it("returns the input when there are no decimals", () => {
    expect(splitPrice("n/a")).toEqual({ integer: "n/a", decimals: "", suffix: "" });
  });
});
