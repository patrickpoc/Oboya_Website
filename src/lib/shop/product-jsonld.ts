import { listPublicPrices } from "@/lib/shop/indicative-price";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";

const AVAILABILITY = {
  in_stock: "https://schema.org/InStock",
  limited: "https://schema.org/LimitedAvailability",
  on_request: "https://schema.org/BackOrder",
} as const;

/** Public prices in USD (else the first currency with one), base + variants. Quote-only products never expose any. */
function publicPrices(product: CmsProduct): { prices: number[]; currency: string } | null {
  const currencies = ["USD", ...Object.keys(product.prices ?? {})];
  for (const currency of currencies) {
    const prices = listPublicPrices(product, currency);
    if (prices.length) return { prices, currency };
  }
  return null;
}

export function buildProductJsonLd(
  product: CmsProduct,
  opts: { url: string; name: string; description?: string; images: string[]; brand: string }
) {
  const money = publicPrices(product);
  const availability = AVAILABILITY[product.stockStatus] ?? AVAILABILITY.on_request;
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: opts.name,
    sku: product.sku || product.id,
    url: opts.url,
    ...(opts.description ? { description: opts.description } : {}),
    ...(opts.images.length > 0 ? { image: opts.images } : {}),
    brand: { "@type": "Brand", name: opts.brand },
    ...(money
      ? {
          offers:
            new Set(money.prices).size > 1
              ? {
                  "@type": "AggregateOffer",
                  url: opts.url,
                  lowPrice: Math.min(...money.prices),
                  highPrice: Math.max(...money.prices),
                  offerCount: money.prices.length,
                  priceCurrency: money.currency,
                  availability,
                }
              : {
                  "@type": "Offer",
                  url: opts.url,
                  price: money.prices[0],
                  priceCurrency: money.currency,
                  availability,
                },
        }
      : {}),
  };
}

export function buildBreadcrumbJsonLd(items: { name: string; url: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

export function buildItemListJsonLd(items: { name: string; url: string; image?: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    numberOfItems: items.length,
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      url: item.url,
      name: item.name,
      ...(item.image ? { image: item.image } : {}),
    })),
  };
}

export { serializeJsonLd } from "@/lib/seo/jsonld";
