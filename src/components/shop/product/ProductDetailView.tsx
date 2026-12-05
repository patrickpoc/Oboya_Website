"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { ProductColorThumbnailPicker } from "@/components/shop/product/ProductColorThumbnailPicker";
import { ProductDescriptionContent } from "@/components/shop/product/ProductDescriptionContent";
import { ProductGallery } from "@/components/shop/drawers/ProductGallery";
import { SpecificationTable } from "@/components/shop/drawers/SpecificationTable";
import { DownloadsList } from "@/components/shop/drawers/DownloadsList";
import { RelatedProductsCarousel } from "@/components/shop/product/RelatedProductsCarousel";
import { useShop } from "@/contexts/ShopContext";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import {
  DEFAULT_COLOR_VARIANT_ID,
  getActiveVariant,
  getDisplayColorVariants,
  getFeaturedColorVariantId,
  getGalleryImagesForVariant,
  hasColorVariants,
  resolveVariantPrice,
  resolveVariantSku,
  resolveVariantMoq,
  toCartVariantId,
  getVariantOptionKind,
} from "@/lib/shop/color-variants";
import { useProductDescription } from "@/lib/shop/use-product-description";
import { useProductName } from "@/lib/shop/use-product-name";
import { RfqBadge } from "@/components/shop/product/RfqBadge";
import { getEffectiveSaleMode } from "@/lib/shop/sale-mode";
import { LocalPriceBadge } from "@/components/shop/product/LocalPriceBadge";
import { formatShopPrice } from "@/lib/shop/format-price";
import { pickLocalizedLabel } from "@/lib/shop/localized-label";
import { buttonVariants } from "@/components/ui/button";

interface ProductDetailViewProps {
  product: CmsProduct;
}

export function ProductDetailView({ product: initialProduct }: ProductDetailViewProps) {
  const t = useTranslations("shop");
  const searchParams = useSearchParams();
  const {
    displayCurrency: currency,
    isAllCountries,
    categories,
    openAddToQuoteDialog,
    getProductById,
    shopConfig,
  } = useShop();
  const getProductName = useProductName();
  const { getDescriptionHtml, getExcerpt, locale } = useProductDescription();

  // Prefer live catalog product (colorVariants + imageColorIds) over SSG props.
  const liveProduct = getProductById(initialProduct.id) as CmsProduct | undefined;
  const product = useMemo(() => {
    if (!liveProduct) return initialProduct;
    return {
      ...initialProduct,
      ...liveProduct,
      // Keep localized CMS fields from the server render when present.
      name: initialProduct.name ?? liveProduct.name,
      shortDescription:
        initialProduct.shortDescription ?? liveProduct.shortDescription,
      description: initialProduct.description ?? liveProduct.description,
      seo: initialProduct.seo ?? liveProduct.seo,
      colorVariants: liveProduct.colorVariants ?? initialProduct.colorVariants,
      imageColorIds: liveProduct.imageColorIds ?? initialProduct.imageColorIds,
      defaultColor: liveProduct.defaultColor ?? initialProduct.defaultColor,
      defaultColorName:
        liveProduct.defaultColorName ?? initialProduct.defaultColorName,
      images: liveProduct.images?.length
        ? liveProduct.images
        : initialProduct.images,
    } as CmsProduct;
  }, [initialProduct, liveProduct]);

  const variants = useMemo(() => getDisplayColorVariants(product), [product]);
  const featuredVariantId = getFeaturedColorVariantId(product);
  const initialVariantId = searchParams.get("variant") || featuredVariantId;
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(
    initialVariantId
  );

  useEffect(() => {
    const fromUrl = searchParams.get("variant");
    if (fromUrl && variants.some((variant) => variant.id === fromUrl)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- follow ?variant= on client-side navigation
      setSelectedVariantId(fromUrl);
      return;
    }
    if (!fromUrl && hasColorVariants(product)) {
      setSelectedVariantId(featuredVariantId);
    }
  }, [featuredVariantId, product, searchParams, variants]);

  const activeVariant = getActiveVariant(product, selectedVariantId);
  const name = getProductName(product);
  const category = categories.find((item) => item.id === product.categoryId);
  const price = currency
    ? resolveVariantPrice(product, activeVariant, currency)
    : 0;
  const isQuote = getEffectiveSaleMode(product) === "quote";
  const displaySku = resolveVariantSku(product, activeVariant);
  const displayMoq = resolveVariantMoq(product, activeVariant);
  const descriptionHtml = getDescriptionHtml(product.description);
  const excerpt = getExcerpt({
    shortDescription: product.shortDescription,
    description: product.description,
  });

  const galleryImages = useMemo(() => {
    return getGalleryImagesForVariant(product, activeVariant?.id ?? null);
    // eslint-disable-next-line react-hooks/preserve-manual-memoization -- stable identity is required: ProductGallery resets the active image whenever `images` changes
  }, [activeVariant, product]);

  return (
    <div className="mx-auto max-w-6xl px-[var(--container-padding)] py-8 md:py-12">
      <div className="mb-6">
        <Link href="/shop" className="text-sm text-oboya-green hover:underline">
          ← {t("continueBrowsing")}
        </Link>
      </div>

      <div className="grid gap-6 md:grid-cols-2 md:items-start md:gap-8 lg:gap-12">
        <ProductGallery images={galleryImages} alt={name} videos={product.videos} />

        <div className="md:sticky md:top-24 md:self-start">
          <p className="text-xs font-medium uppercase tracking-wide text-oboya-green">
            {category
              ? pickLocalizedLabel(locale, category.name, category.nameI18n)
              : null}
          </p>
          <h1 className="mt-2 font-display text-2xl font-semibold text-oboya-blue-dark md:text-3xl">
            {name}
          </h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-1 text-sm text-muted-foreground">
            <span>{displaySku}</span>
          </p>

          {isQuote ? (
            <div className="mt-4">
              <RfqBadge />
              <p className="mt-2 text-xs text-muted-foreground">{t("rfqHelper")}</p>
            </div>
          ) : isAllCountries && price <= 0 ? (
            <div className="mt-4">
              <LocalPriceBadge />
              <p className="mt-2 text-xs text-muted-foreground">
                {t("selectCountryForPrice")}
              </p>
            </div>
          ) : currency ? (
            <>
              <p className="mt-4 text-2xl font-semibold text-oboya-blue-dark">
                {formatShopPrice(price, currency)}
              </p>
              <p className="text-xs text-muted-foreground">{t("estimatedPrice")}</p>
            </>
          ) : null}

          {hasColorVariants(product) ? (
            <ProductColorThumbnailPicker
              className="mt-5"
              product={product}
              variants={variants}
              selectedId={activeVariant?.id ?? DEFAULT_COLOR_VARIANT_ID}
              onSelect={setSelectedVariantId}
              label={t(getVariantOptionKind(product) === "variation" ? "variationLabel" : "colorLabel")}
            />
          ) : null}

          <p className="mt-4 text-sm font-medium text-oboya-green">
            {t("moq", { count: displayMoq })}
          </p>

          {excerpt ? (
            <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
              {excerpt}
            </p>
          ) : null}

          {shopConfig.rfq.enabled ? (
            <button
              type="button"
              onClick={() =>
                openAddToQuoteDialog(
                  product.id,
                  toCartVariantId(activeVariant?.id)
                )
              }
              className={buttonVariants({
                className:
                  "mt-6 w-full rounded-full bg-oboya-green text-white hover:bg-oboya-green/90 sm:w-auto sm:px-8",
              })}
            >
              {t("addToQuote")}
            </button>
          ) : null}
        </div>
      </div>

      {descriptionHtml ? (
        <div className="mt-12 border-t border-border/60 pt-10">
          <ProductDescriptionContent
            html={descriptionHtml}
            fallbackHtml={product.description.en}
            title={t("productInformation")}
          />
        </div>
      ) : null}

      {product.specs.length > 0 ? (
        <div className="mt-10">
          <h2 className="mb-3 text-lg font-semibold text-oboya-blue-dark">
            {t("specifications")}
          </h2>
          <SpecificationTable specs={product.specs} />
        </div>
      ) : null}

      {product.documents.length > 0 ? (
        <div className="mt-8">
          <DownloadsList documents={product.documents} />
        </div>
      ) : null}

      <RelatedProductsCarousel product={product} />
    </div>
  );
}
