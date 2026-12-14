import { describe, expect, it } from "vitest";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import { buildBreadcrumbJsonLd, buildItemListJsonLd, buildProductJsonLd, serializeJsonLd } from "@/lib/shop/product-jsonld";

const base = {
  id: "P-1",
  sku: "P-1",
  stockStatus: "in_stock",
  saleMode: "stock",
  unlimitedStock: true,
  prices: { USD: 12.5 },
} as unknown as CmsProduct;
const opts = { url: "https://x.test/en/shop/products/P-1", name: "Pot", images: ["https://x.test/a.jpg"], brand: "Oboya" };

describe("product json-ld", () => {
  it("includes price and availability for priced stock products", () => {
    const ld = buildProductJsonLd(base, opts);
    expect((ld as { offers?: object }).offers).toMatchObject({ price: 12.5, priceCurrency: "USD", availability: "https://schema.org/InStock" });
  });

  it("uses AggregateOffer when variants have different prices", () => {
    const ld = buildProductJsonLd({ ...base, colorVariants: [{ id: "v", prices: { USD: 9 } }] } as unknown as CmsProduct, opts);
    expect((ld as { offers?: object }).offers).toMatchObject({ "@type": "AggregateOffer", lowPrice: 9, highPrice: 12.5, offerCount: 2 });
  });

  it("omits offers for quote-only products", () => {
    const ld = buildProductJsonLd({ ...base, saleMode: "quote", stockStatus: "on_request" } as CmsProduct, opts);
    expect(ld).not.toHaveProperty("offers");
  });

  it("omits offers when no positive price exists", () => {
    const ld = buildProductJsonLd({ ...base, prices: {} } as CmsProduct, opts);
    expect(ld).not.toHaveProperty("offers");
  });

  it("numbers breadcrumbs and escapes angle brackets", () => {
    const ld = buildBreadcrumbJsonLd([{ name: "A</script>", url: "u1" }, { name: "B", url: "u2" }]);
    expect(ld.itemListElement[1].position).toBe(2);
    expect(serializeJsonLd(ld)).not.toContain("</script>");
  });
});

describe("item list json-ld", () => {
  it("numbers items from 1 and omits missing images", () => {
    const ld = buildItemListJsonLd([
      { name: "A", url: "https://x.test/a", image: "https://x.test/a.jpg" },
      { name: "B", url: "https://x.test/b" },
    ]);
    expect(ld["@type"]).toBe("ItemList");
    expect(ld.numberOfItems).toBe(2);
    expect(ld.itemListElement[1]).toEqual({ "@type": "ListItem", position: 2, url: "https://x.test/b", name: "B" });
    expect(ld.itemListElement[0]).toMatchObject({ position: 1, image: "https://x.test/a.jpg" });
  });
});
