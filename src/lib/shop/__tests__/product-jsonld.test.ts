import { describe, expect, it } from "vitest";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import { buildBreadcrumbJsonLd, buildProductJsonLd, serializeJsonLd } from "@/lib/shop/product-jsonld";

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
