import { NextResponse } from "next/server";
import { readProducts } from "@/lib/cms/server/products.server";
import { readPopularQuoteProductIds } from "@/lib/shop/checkout/popular-products.server";

/**
 * Public "best sellers" ids (ranked by quotes in the last 90 days).
 * Statically cached on the CDN for an hour, so it uses no request-time APIs and
 * therefore cannot (and need not) be rate limited; the origin is hit at most once
 * per revalidation. Only published, non-deleted products are returned. An empty list is a valid response, so read failures never throw.
 */
export const dynamic = "force-static";
export const revalidate = 3600;

export async function GET() {
  try {
    const [ids, products] = await Promise.all([
      readPopularQuoteProductIds(),
      readProducts({ fields: "table", skipPurge: true, source: "shop-popular" }),
    ]);
    const published = new Set(
      products.filter((p) => p.status === "published" && !p.deletedAt).map((p) => p.id)
    );
    return NextResponse.json({ ids: ids.filter((id) => published.has(id)) });
  } catch {
    return NextResponse.json({ ids: [] });
  }
}
