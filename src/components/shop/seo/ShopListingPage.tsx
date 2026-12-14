import { Suspense, type ComponentProps } from "react";
import { getTranslations } from "next-intl/server";
import { SiteLayout } from "@/components/layouts/SiteLayout";
import { ShopPageContent } from "@/components/shop/ShopPageContent";
import { ShopSeoListing } from "@/components/shop/seo/ShopSeoListing";
import { siteConfig } from "@/constants/site";
import { buildBreadcrumbJsonLd, serializeJsonLd } from "@/lib/shop/product-jsonld";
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
  const breadcrumb = trail
    ? buildBreadcrumbJsonLd([
        { name: t("seo.breadcrumbHome"), url: at("") },
        { name: t("metaTitle"), url: at("/shop") },
        ...trail.map((item) => ({ name: item.name, url: at(item.path) })),
      ])
    : null;

  return (
    <SiteLayout>
      {breadcrumb ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumb) }}
        />
      ) : null}
      <Suspense>
        <ShopPageContent heading={listing.heading} seo={<ShopSeoListing {...listing} />} />
      </Suspense>
    </SiteLayout>
  );
}
