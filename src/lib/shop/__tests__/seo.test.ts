import { describe, expect, it } from "vitest";
import { sitemapAlternates } from "@/lib/shop/seo";

describe("sitemapAlternates", () => {
  it("lists every locale plus x-default", () => {
    const { languages } = sitemapAlternates("shop/c/pots");
    expect(Object.keys(languages)).toHaveLength(5);
    expect(languages["x-default"]).toBe("https://www.oboya-horticulture.com/en/shop/c/pots");
  });
  it("handles the home path", () => {
    expect(sitemapAlternates("").languages["pt-BR"]).toBe("https://www.oboya-horticulture.com/pt-BR");
  });
});
