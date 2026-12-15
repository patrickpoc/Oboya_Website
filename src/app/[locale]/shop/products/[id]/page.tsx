import { notFound, permanentRedirect } from "next/navigation";
import { Suspense } from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SiteLayout } from "@/components/layouts/SiteLayout";
import { ProductDetailView } from "@/components/shop/product/ProductDetailView";
import { ShopHeader } from "@/components/shop/header/ShopHeader";
import { ShopOverlays } from "@/components/shop/ShopOverlays";
import { readPublishedProductByParam } from "@/lib/cms/readers";
import { pickLocalized } from "@/lib/cms/utils";
import { stripHtmlToPlainText } from "@/lib/cms/sanitize-rich-html.shared";
import { toPublicProduct } from "@/lib/cms/server/public-product";
import { siteConfig } from "@/constants/site";
import { readMarketplaceFilters } from "@/lib/cms/server/marketplace-config.server";
import { categoryRoutePath } from "@/lib/shop/category-routes";
import { pickLocalizedLabel } from "@/lib/shop/localized-label";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildBreadcrumbJsonLd, buildProductJsonLd } from "@/lib/shop/product-jsonld";
import { shopAlternates } from "@/lib/shop/seo";
import { remapProductId } from "@/lib/shop/product-id-remap";

const absolute = (src: string) => (src.startsWith("http") ? src : `${siteConfig.url}${src.startsWith("/") ? "" : "/"}${src}`);

type Props = { params: Promise<{ locale: string; id: string }> };

/** Nothing prebuilt: each PDP renders on first visit and is cached until its product changes. */
export async function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, id } = await params;
  const product = await readPublishedProductByParam(remapProductId(id));
  if (!product) return { title: "Not Found" };

  const seoTitle = pickLocalized(product.seo.title, locale);
  const name = pickLocalized(product.name, locale);
  const seoDescription = pickLocalized(product.seo.description, locale);
  const shortDescription = pickLocalized(product.shortDescription, locale);
  const descriptionText =
    seoDescription ||
    shortDescription ||
    stripHtmlToPlainText(pickLocalized(product.description, locale));

  const title = seoTitle || name;
  const description = descriptionText || undefined;
  const image = product.images?.[0] ? absolute(product.images[0]) : undefined;
  const alternates = shopAlternates(locale, `/shop/products/${product.sku?.trim() || product.id}`);

  return {
    title,
    description,
    alternates,
    openGraph: {
      type: "website",
      title,
      description,
      url: alternates.canonical,
      ...(image ? { images: [{ url: image, alt: name }] } : {}),
    },
    twitter: {
      card: image ? "summary_large_image" : "summary",
      title,
      description,
      ...(image ? { images: [image] } : {}),
    },
  };
}

export default async function ProductDetailPage({ params }: Props) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  const remapped = remapProductId(id);
  const product = await readPublishedProductByParam(remapped);
  if (!product) notFound();

  const canonical = product.sku?.trim() || product.id;
  if (id !== canonical) {
    permanentRedirect(`/${locale}/shop/products/${canonical}`);
  }

  const { categories } = await readMarketplaceFilters();
  const category = categories.find((c) => c.id === product.categoryId);
  const subcategory = category?.subcategories.find((s) => s.id === product.subcategoryId);
  const name = pickLocalized(product.name, locale);
  const at = (path: string) => `${siteConfig.url}/${locale}${path}`;
  const url = at(`/shop/products/${canonical}`);
  const tShop = await getTranslations({ locale, namespace: "shop" });
  const trail = [
    { name: tShop("seo.breadcrumbHome"), url: at("") },
    { name: tShop("metaTitle"), url: at("/shop") },
  ];
  if (category) {
    trail.push({
      name: pickLocalizedLabel(locale, category.name, category.nameI18n),
      url: at(categoryRoutePath(category)),
    });
    if (subcategory) {
      trail.push({
        name: pickLocalizedLabel(locale, subcategory.name, subcategory.nameI18n),
        url: at(categoryRoutePath(category, subcategory)),
      });
    }
  }
  trail.push({ name, url });
  const description =
    pickLocalized(product.shortDescription, locale) ||
    stripHtmlToPlainText(pickLocalized(product.description, locale));
  const jsonLd = [
    buildProductJsonLd(toPublicProduct(product) as typeof product, {
      url,
      name,
      description: description || undefined,
      images: (product.images ?? []).slice(0, 6).map(absolute),
      brand: siteConfig.name,
    }),
    buildBreadcrumbJsonLd(trail),
  ];

  return (
    <SiteLayout breadcrumbs={trail.map((c) => ({ name: c.name, path: c.url.slice(siteConfig.url.length) }))}>
      <JsonLd data={jsonLd} />
      <Suspense>
        <ShopHeader />
        <ProductDetailView product={toPublicProduct(product)} />
        <ShopOverlays />
      </Suspense>
    </SiteLayout>
  );
}
