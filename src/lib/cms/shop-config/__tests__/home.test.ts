import { describe, expect, it } from "vitest";
import { normalizeShopConfig, validateShopConfigForSave } from "../defaults";

describe("normalizeShopConfig home", () => {
  it("promotes a legacy enabled banner to the first hero slide and mirrors it back", () => {
    const config = normalizeShopConfig({
      banner: { enabled: true, imageUrl: "https://x/img.jpg", href: "/en/shop", titleI18n: { en: "Hi" } },
    });
    expect(config.home.banners).toHaveLength(1);
    expect(config.home.banners[0]).toMatchObject({ id: "slide-1", enabled: true, imageUrl: "https://x/img.jpg" });
    expect(config.banner.enabled).toBe(true);
    expect(config.banner.titleI18n.en).toBe("Hi");
  });

  it("prefers home.banners, drops enabled slides without image and caps at 6", () => {
    const config = normalizeShopConfig({
      banner: { enabled: true, imageUrl: "https://x/legacy.jpg" },
      home: {
        banners: [
          { id: "a", enabled: true, imageUrl: "" },
          { id: "b", enabled: true, imageUrl: "https://x/b.jpg", eyebrowI18n: { en: "New" } },
          ...Array.from({ length: 6 }, (_, i) => ({ id: `x${i}`, enabled: false })),
        ],
      },
    });
    expect(config.home.banners).toHaveLength(6);
    expect(config.home.banners[0].enabled).toBe(false);
    expect(config.home.banners[1].eyebrowI18n.en).toBe("New");
    expect(config.banner.imageUrl).toBe("https://x/b.jpg");
  });

  it("defaults the trust strip to four items and clamps icons", () => {
    const base = normalizeShopConfig({});
    expect(base.home.trust.map((item) => item.icon)).toEqual(["factory", "shield", "clock", "headset"]);
    expect(base.home.banners).toEqual([]);
    expect(base.banner.enabled).toBe(false);
    const custom = normalizeShopConfig({ home: { trust: [{ id: "t", icon: "nope", titleI18n: { en: "A" } }] } });
    expect(custom.home.trust).toHaveLength(1);
    expect(custom.home.trust[0]).toMatchObject({ icon: "factory", titleI18n: { en: "A" } });
  });

  it("validates enabled slides without an image", () => {
    const config = normalizeShopConfig({});
    config.home.banners = [{ ...config.home.banners[0], ...normalizeShopConfig({ home: { banners: [{ enabled: false }] } }).home.banners[0], enabled: true, imageUrl: "" }];
    expect(validateShopConfigForSave(config)).toMatch(/hero slide/);
  });

  it("sanitizes hrefs and image urls", () => {
    const href = (value: string) =>
      normalizeShopConfig({ home: { banners: [{ href: value, imageUrl: "/a.jpg" }] } }).home.banners[0].href;
    for (const bad of [
      "javascript:alert(1)",
      " JaVaScRiPt:alert(1)",
      "data:text/html,<script>1</script>",
      "//evil.com",
      "/\\evil.com",
    ]) {
      expect(href(bad)).toBe("");
    }
    expect(href("https://ok.com/x")).toBe("https://ok.com/x");
    expect(href("/en/shop?category=a")).toBe("/en/shop?category=a");
    expect(href("#best-sellers")).toBe("#best-sellers");
    const image = normalizeShopConfig({ home: { banners: [{ imageUrl: "javascript:alert(1)", enabled: true }] } });
    expect(image.home.banners[0]).toMatchObject({ imageUrl: "", enabled: false });
  });

  it("caps text and url lengths", () => {
    const config = normalizeShopConfig({
      home: {
        banners: [{ href: `/${"a".repeat(2100)}`, titleI18n: { en: "x".repeat(900) } }],
        benefitBulletsI18n: { en: "y".repeat(3000) },
      },
    });
    expect(config.home.banners[0].href).toBe("");
    expect(config.home.banners[0].titleI18n.en).toHaveLength(500);
    expect(config.home.benefitBulletsI18n.en).toHaveLength(2000);
  });

  it("migrates a disabled legacy banner with an image into slide 1 and stays idempotent", () => {
    const legacy = normalizeShopConfig({ banner: { enabled: false, imageUrl: "https://x/i.jpg" } });
    expect(legacy.home.banners[0]).toMatchObject({ enabled: false, imageUrl: "https://x/i.jpg" });
    expect(legacy.banner.enabled).toBe(false);
    const titled = normalizeShopConfig({ banner: { titleI18n: { es: "Hola" } } });
    expect(titled.home.banners).toHaveLength(1);

    const two = normalizeShopConfig({
      home: {
        banners: [
          { id: "a", enabled: false, imageUrl: "/a.jpg", href: "/en/shop" },
          { id: "b", enabled: true, imageUrl: "/b.jpg", titleI18n: { en: "B" } },
        ],
      },
    });
    expect(two.banner.imageUrl).toBe("/b.jpg");
    expect(normalizeShopConfig(two)).toEqual(two);
  });

  it("normalizes malformed payloads before validation", () => {
    const config = normalizeShopConfig({ home: { banners: "x", trust: 5 }, rfq: 3 });
    expect(config.home.banners).toEqual([]);
    expect(validateShopConfigForSave(normalizeShopConfig({ home: { banners: [null, 4, { enabled: true }] } }))).toBeNull();
  });
});

describe("normalizeShopConfig header quick links", () => {
  it("defaults all off, incl. old configs", async () => {
    const { normalizeShopConfig } = await import("../defaults");
    const off = { offers: false, bestSellers: false, quote: false };
    expect(normalizeShopConfig({}).header.quickLinks).toEqual(off);
    expect(normalizeShopConfig({ header: { quickLinks: { offers: "yes" } } }).header.quickLinks).toEqual(off);
    expect(
      normalizeShopConfig({ header: { quickLinks: { offers: true, quote: true } } }).header.quickLinks
    ).toEqual({ offers: true, bestSellers: false, quote: true });
  });
});
