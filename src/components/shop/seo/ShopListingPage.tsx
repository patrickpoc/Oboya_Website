import { Suspense, type ComponentProps } from "react";
import { getTranslations } from "next-intl/server";
import { SiteLayout } from "@/components/layouts/SiteLayout";
import { ShopPageContent } from "@/components/shop/ShopPageContent";
import { ShopSeoListing } from "@/components/shop/seo/ShopSeoListing";
import { JsonLd } from "@/components/seo/JsonLd";
import { siteConfig } from "@/constants/site";
import { buildBreadcrumbJsonLd, buildItemListJsonLd } from "@/lib/shop/product-jsonld";
import { pickLocalized } from "@/lib/cms/utils";
import { resolveVariantImage } from "@/lib/shop/color-variants";
import type { ShopProduct } from "@/lib/shop/types";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import type { ShopCategory } from "@/lib/shop/types";

type Props = {
  locale: string;
  heading: string;
  basePath: string;
  items: CmsProduct[];
  page: number;
  totalPages: number;
  categories: ShopCategory[];
  activeCategoryId?: string;
  /** Breadcrumb trail after "Home"; omitted on the shop root. */
  trail?: { name: string; path: string }[];
  home?: ComponentProps<typeof ShopSeoListing>["home"];
};

/** Shared shell of /shop and /shop/c/...: SSR listing inside the interactive shop. */
export async function ShopListingPage({ trail, ...listing }: Props) {
  const t = await getTranslations({ locale: listing.locale, namespace: "shop" });
  const at = (path: string) => `${siteConfig.url}/${listing.locale}${path}`;
  const crumbs = [
    { name: t("seo.breadcrumbHome"), path: `/${listing.locale}` },
    { name: t("metaTitle"), path: `/${listing.locale}/shop` },
    ...(trail ?? []).map((item) => ({ name: item.name, path: `/${listing.locale}${item.path}` })),
  ];
  const breadcrumb = buildBreadcrumbJsonLd(crumbs.map((c) => ({ name: c.name, url: `${siteConfig.url}${c.path}` })));

  const itemList = listing.items.length
    ? buildItemListJsonLd(
        listing.items.map((item) => {
          const image = resolveVariantImage(item as unknown as ShopProduct, null);
          return {
            name: pickLocalized(item.name, listing.locale),
            url: at(`/shop/products/${item.sku || item.id}`),
            ...(image ? { image: image.startsWith("/") ? `${siteConfig.url}${image}` : image } : {}),
          };
        })
      )
    : null;

  return (
    <SiteLayout breadcrumbs={crumbs}>
      {itemList ? <JsonLd data={itemList} /> : null}
      <JsonLd data={breadcrumb} />
      <Suspense>
        <ShopPageContent heading={listing.heading} seo={<ShopSeoListing {...listing} />} />
      </Suspense>
    </SiteLayout>
  );
}
