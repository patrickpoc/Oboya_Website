import { getTranslations } from "next-intl/server";
import { ShopListingPage } from "@/components/shop/seo/ShopListingPage";
import { readMarketplaceShopConfig } from "@/lib/cms/server/marketplace-config.server";
import { paginateListing, readShopSeoCatalog } from "@/lib/shop/catalog-server";

/** SSR listing of the shop root for one (already validated) page number. */
export async function ShopRootListing({ locale, page }: { locale: string; page: number }) {
  const [{ products, categories }, t] = await Promise.all([
    readShopSeoCatalog(),
    getTranslations({ locale, namespace: "shop" }),
  ]);
  const listing = paginateListing(products, { page });
  // Page 1 mirrors the client ShopHome (hero, categories, best sellers) so hydration does not jump.
  const home =
    listing.page === 1
      ? { products, heroSlides: (await readMarketplaceShopConfig()).home.banners }
      : undefined;

  return (
    <ShopListingPage
      locale={locale}
      heading={t("seo.h1")}
      basePath="/shop"
      items={listing.items}
      page={listing.page}
      totalPages={listing.totalPages}
      categories={categories}
      home={home}
    />
  );
}
