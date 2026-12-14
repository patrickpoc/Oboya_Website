import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ShopRootListing } from "@/components/shop/seo/ShopRootListing";
import { shopAlternates } from "@/lib/shop/seo";

type Props = { params: Promise<{ locale: string }> };

// No searchParams here: the page stays static/ISR. Pagination lives in /shop/page/[n];
// filters, sort and legacy ?category= ids are applied client-side from the URL.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "shop" });
  return {
    title: t("seo.title"),
    description: t("seo.description"),
    alternates: shopAlternates(locale, "/shop"),
  };
}

export default async function ShopPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <ShopRootListing locale={locale} page={1} />;
}
