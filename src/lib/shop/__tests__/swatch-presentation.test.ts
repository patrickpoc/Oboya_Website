import { describe, expect, it } from "vitest";
import {
  buildDefaultColorVariant,
  createEmptyColorVariant,
  getSwatchPresentation,
  getVariantOptionKind,
  isValidVariationLabel,
  normalizeColorVariants,
  resolveDefaultVariationLabel,
  sanitizeVariationLabel,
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

describe("variation mode validation", () => {
  const variation = (over: Partial<ProductColorVariant> = {}): ProductColorVariant => ({
    id: "v1",
    name: "Medium",
    nameI18n: { en: "Medium", "pt-BR": "", es: "", "zh-CN": "" },
    sku: "S-M",
    moq: 1,
    color: "",
    image: "x.png",
    prices: {},
    sortOrder: 0,
    swatchType: "label",
    swatchLabel: "M",
    ...over,
  });
  // No default color needed in variation mode.
  const opts = { defaultColor: "", defaultColorName: { en: "Small" }, defaultSwatchLabel: "S" };

  it("needs no color hex", () => {
    expect(validateColorVariants([variation()], opts)).toBeNull();
  });
  it("requires a name", () => {
    expect(validateColorVariants([variation({ name: "", nameI18n: { en: "" } })], opts)).toMatch(
      /needs a name/
    );
    expect(validateColorVariants([variation()], { ...opts, defaultColorName: { en: "" } })).toMatch(
      /default variation/
    );
  });
  it("accepts only 1-2 letters or digits", () => {
    for (const bad of ["", "ABC", "M!", "-"]) {
      expect(validateColorVariants([variation({ swatchLabel: bad })], opts)).toMatch(/label/);
    }
    for (const ok of ["M", "10", "xl", "2X"]) {
      expect(validateColorVariants([variation({ swatchLabel: ok })], opts)).toBeNull();
    }
  });
  it("rejects duplicate labels, including the default one", () => {
    const two = [variation(), variation({ id: "v2", name: "Large", nameI18n: { en: "Large" }, sku: "S-L" })];
    expect(validateColorVariants(two, opts)).toMatch(/Duplicate variation label/);
    expect(validateColorVariants([variation({ swatchLabel: "s" })], opts)).toMatch(
      /Duplicate variation label/
    );
  });
  it("rejects an invalid default label", () => {
    expect(validateColorVariants([variation()], { ...opts, defaultSwatchLabel: "?!" })).toMatch(
      /default variation/
    );
  });
});

describe("variation helpers", () => {
  it("sanitizes labels", () => {
    expect(sanitizeVariationLabel(" x-l!")).toBe("xl");
    expect(sanitizeVariationLabel("123")).toBe("12");
    expect(isValidVariationLabel("M")).toBe(true);
    expect(isValidVariationLabel("M!")).toBe(false);
  });
  it("does not invent a color for variations", () => {
    const [v] = normalizeColorVariants([{ id: "a", name: "M", swatchType: "label", swatchLabel: "M" }]);
    expect(v!.color).toBe("");
    const [c] = normalizeColorVariants([{ id: "b", name: "Red" }]);
    expect(c!.color).toBe("#888888");
    expect(createEmptyColorVariant(0, [], "", "variation")).toMatchObject({
      color: "",
      swatchType: "label",
    });
  });
  it("reports option kind", () => {
    expect(getVariantOptionKind({ colorVariants: [] })).toBe("color");
    expect(
      getVariantOptionKind({ colorVariants: [{ swatchType: "label" }] as never })
    ).toBe("variation");
  });
});

describe("unicode labels and default label resolution", () => {
  it("accepts Unicode letters/digits by code point", () => {
    expect(isValidVariationLabel("大")).toBe(true);
    expect(isValidVariationLabel("É2")).toBe(true);
    expect(isValidVariationLabel("ABC")).toBe(false);
    expect(sanitizeVariationLabel("大-小!中")).toBe("大小");
  });
  it("resolves the default label in one place", () => {
    expect(resolveDefaultVariationLabel({ defaultSwatchLabel: "p-", defaultColorName: { en: "Small" } })).toBe("p");
    expect(resolveDefaultVariationLabel({ defaultColorName: { en: "Small" } })).toBe("Sm");
    expect(resolveDefaultVariationLabel({})).toBe("");
  });
  it("validator rejects an invalid explicit default label but derives from the name otherwise", () => {
    const v = {
      id: "v1", name: "M", nameI18n: { en: "M" }, sku: "S-M", moq: 1, color: "", image: "x.png",
      prices: {}, sortOrder: 0, swatchType: "label" as const, swatchLabel: "大",
    };
    expect(validateColorVariants([v], { defaultColorName: { en: "Small" }, defaultSwatchLabel: "?!" })).toMatch(/default variation/);
    expect(validateColorVariants([v], { defaultColorName: { en: "Small" } })).toBeNull();
  });
});
