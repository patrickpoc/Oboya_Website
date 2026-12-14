import { getEffectiveSaleMode } from "@/lib/shop/sale-mode";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";

const AVAILABILITY = {
  in_stock: "https://schema.org/InStock",
  limited: "https://schema.org/LimitedAvailability",
  on_request: "https://schema.org/BackOrder",
} as const;

/** Lowest positive public price, preferring USD. Quote-only products never expose one. */
function publicPrice(product: CmsProduct): { price: number; currency: string } | null {
  if (getEffectiveSaleMode(product) === "quote") return null;
  const entries = Object.entries(product.prices ?? {}).filter(
    ([, value]) => typeof value === "number" && value > 0
  ) as [string, number][];
  if (entries.length === 0) return null;
  const [currency, price] = entries.find(([code]) => code === "USD") ?? entries[0];
  return { price, currency };
}

export function buildProductJsonLd(
  product: CmsProduct,
  opts: { url: string; name: string; description?: string; images: string[]; brand: string }
) {
  const money = publicPrice(product);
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
          offers: {
            "@type": "Offer",
            url: opts.url,
            price: money.price,
            priceCurrency: money.currency,
            availability: AVAILABILITY[product.stockStatus] ?? AVAILABILITY.on_request,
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

/** Safe for `<script type="application/ld+json">`: escapes `<` so content cannot close the tag. */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
