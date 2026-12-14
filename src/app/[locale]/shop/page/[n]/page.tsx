import { notFound, permanentRedirect } from "next/navigation";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ShopRootListing } from "@/components/shop/seo/ShopRootListing";
import { routing } from "@/i18n/routing";
import { listingTotalPages, parsePageSegment, readShopSeoCatalog } from "@/lib/shop/catalog-server";
import { shopAlternates } from "@/lib/shop/seo";

type Props = { params: Promise<{ locale: string; n: string }> };

/** Pages 2..N of the shop root; anything else renders on demand and redirects/404s. */
export async function generateStaticParams() {
  const { products } = await readShopSeoCatalog();
  const total = listingTotalPages(products);
  return routing.locales.flatMap((locale) =>
    Array.from({ length: total - 1 }, (_, i) => ({ locale, n: String(i + 2) }))
  );
}

/** Validated page number; page 1 / junk -> base path, past the end -> 404. */
async function resolvePage({ params }: Props) {
  const { locale, n } = await params;
  const page = parsePageSegment(n);
  if (page === null) notFound();
  if (page <= 1) permanentRedirect(`/${locale}/shop`);
  const { products } = await readShopSeoCatalog();
  if (page > listingTotalPages(products)) notFound();
  return { locale, page };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { locale, page } = await resolvePage(props);
  const t = await getTranslations({ locale, namespace: "shop" });
  return {
    title: t("seo.pagedTitle", { title: t("seo.title"), page }),
    description: t("seo.description"),
    alternates: shopAlternates(locale, "/shop", page),
  };
}

export default async function ShopPageN(props: Props) {
  const { locale, page } = await resolvePage(props);
  setRequestLocale(locale);
  return <ShopRootListing locale={locale} page={page} />;
}
