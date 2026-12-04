import { describe, expect, it } from "vitest";
import {
  buildDefaultColorVariant,
  getSwatchPresentation,
  validateColorVariants,
} from "@/lib/shop/color-variants";
import type { ProductColorVariant } from "@/lib/shop/types";

const base = { color: "#112233" };

describe("getSwatchPresentation", () => {
  it("renders color by default", () => {
    expect(getSwatchPresentation(base)).toEqual({ kind: "color", color: "#112233" });
  });
  it("renders label, compact for 2 chars", () => {
    expect(getSwatchPresentation({ ...base, swatchType: "label", swatchLabel: "P" })).toEqual({
      kind: "label",
      label: "P",
      compact: false,
    });
    expect(getSwatchPresentation({ ...base, swatchType: "label", swatchLabel: "GGX" })).toEqual({
      kind: "label",
      label: "GG",
      compact: true,
    });
  });
  it("falls back to color when label empty", () => {
    expect(getSwatchPresentation({ ...base, swatchType: "label", swatchLabel: " " }).kind).toBe(
      "color"
    );
  });
});

describe("label mode", () => {
  const variant: ProductColorVariant = {
    id: "v1",
    name: "Large",
    nameI18n: { en: "Large", "pt-BR": "", es: "", "zh-CN": "" },
    sku: "S-L",
    moq: 1,
    color: "#4DAF4E",
    image: "x.png",
    prices: {},
    sortOrder: 0,
    swatchType: "label",
    swatchLabel: "",
  };
  const opts = { defaultColor: "#000000", defaultColorName: { en: "Small" } };
  it("requires a label", () => {
    expect(validateColorVariants([variant], opts)).toMatch(/label/);
    expect(validateColorVariants([{ ...variant, swatchLabel: "L" }], opts)).toBeNull();
  });
  it("default variant takes label from its name", () => {
    const d = buildDefaultColorVariant({
      sku: "S",
      moq: 1,
      defaultColor: "#000000",
      defaultColorName: { en: "S", "pt-BR": "", es: "", "zh-CN": "" },
      images: [],
      prices: {},
      colorVariants: [variant],
    });
    expect(getSwatchPresentation(d)).toMatchObject({ kind: "label", label: "S" });
  });
});

describe("default swatch label", () => {
  const base = {
    sku: "S",
    moq: 1,
    defaultColor: "#111111",
    defaultColorName: { en: "Black" },
    images: ["/a.webp"],
    prices: {},
    colorVariants: [{ swatchType: "label" as const, swatchLabel: "M" }] as never,
  };
  it("uses the explicit label, falling back to the name's first 2 chars", () => {
    expect(buildDefaultColorVariant({ ...base, defaultSwatchLabel: "P" }).swatchLabel).toBe("P");
    expect(buildDefaultColorVariant(base).swatchLabel).toBe("Bl");
    expect(buildDefaultColorVariant({ ...base, defaultSwatchLabel: "  " }).swatchLabel).toBe("Bl");
  });
  it("is ignored outside Variation mode", () => {
    expect(buildDefaultColorVariant({ ...base, colorVariants: [], defaultSwatchLabel: "P" }).swatchType).toBeUndefined();
  });
});
