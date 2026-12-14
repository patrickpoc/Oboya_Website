"use client";

import { useAdminMarketplaceCatalog } from "@/hooks/use-admin-marketplace-catalog";
import { ProductColorVariantsCard } from "@/components/admin/marketplace/ProductColorVariantsCard";
import { ProductDescriptionCard } from "@/components/admin/marketplace/ProductDescriptionCard";
import { ProductImagesCard } from "@/components/admin/marketplace/ProductImagesCard";
import { ProductMarketsCard } from "@/components/admin/marketplace/ProductMarketsCard";
import { ProductPublicationCard } from "@/components/admin/marketplace/ProductPublicationCard";
import { ProductRegistrationCard } from "@/components/admin/marketplace/ProductRegistrationCard";
import { ProductLogisticsCard } from "@/components/admin/marketplace/ProductLogisticsCard";
import { ProductRelatedProductsCard } from "@/components/admin/marketplace/ProductRelatedProductsCard";
import { ProductSeoCard } from "@/components/admin/marketplace/ProductSeoCard";
import { ProductVideosCard } from "@/components/admin/marketplace/ProductVideosCard";
import { ProductTaxonomyCard } from "@/components/admin/marketplace/ProductTaxonomyCard";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";

export type ProductPatch =
  | Partial<CmsProduct>
  | ((current: CmsProduct) => Partial<CmsProduct>);

interface ProductEditorFormProps {
  product: CmsProduct;
  /**
   * Receives an updater so patches merge into the latest state. Merging into the
   * rendered `product` loses edits made meanwhile (e.g. typing while an image uploads).
   */
  onChange: (updater: (current: CmsProduct) => CmsProduct) => void;
  /** Reports whether the boost input holds a savable value. */
  onBoostValidityChange?: (valid: boolean) => void;
}

export function createEmptyCmsProduct(seed?: {
  categoryId?: string;
  subcategoryId?: string;
  sku?: string;
}): CmsProduct {
  const sku = seed?.sku?.trim() ?? "";
  return {
    id: sku,
    sku,
    moq: 1,
    categoryId: seed?.categoryId ?? "",
    subcategoryId: seed?.subcategoryId ?? "",
    images: [""],
    imageColorIds: [[]],
    tags: [],
    availability: {},
    enabledCountries: {},
    prices: {},
    application: [],
    cultures: [],
    certifications: [],
    countryOfOrigin: "",
    saleMode: "stock",
    boost: 0,
    stockStatus: "in_stock",
    stockQuantity: null,
    unlimitedStock: true,
    specs: [],
    documents: [],
    relatedProductIds: [],
    categoryIds: [],
    subcategoryIds: [],
    videos: [],
    relatedFilters: null,
    logistics: {},
    defaultColor: "",
    defaultColorName: { en: "", "pt-BR": "", es: "", "zh-CN": "" },
    featuredColorId: "",
    colorVariants: [],
    name: { en: "", "pt-BR": "", es: "", "zh-CN": "" },
    shortDescription: { en: "", "pt-BR": "", es: "", "zh-CN": "" },
    description: { en: "", "pt-BR": "", es: "", "zh-CN": "" },
    status: "draft",
    seo: {
      title: { en: "", "pt-BR": "", es: "", "zh-CN": "" },
      description: { en: "", "pt-BR": "", es: "", "zh-CN": "" },
    },
    deletedAt: null,
    purgeAt: null,
  };
}

export function ProductEditorForm({
  product,
  onChange,
  onBoostValidityChange,
}: ProductEditorFormProps) {
  const { catalog, currencies, loading: catalogLoading } = useAdminMarketplaceCatalog();

  const update = (patch: ProductPatch) =>
    onChange((current) => ({
      ...current,
      ...(typeof patch === "function" ? patch(current) : patch),
    }));

  return (
    <div className="space-y-6">
      <ProductRegistrationCard
        product={product}
        currencies={currencies}
        currenciesLoading={catalogLoading}
        onUpdate={update}
        onBoostValidityChange={onBoostValidityChange}
      />

      <ProductColorVariantsCard
        product={product}
        currencies={currencies}
        currenciesLoading={catalogLoading}
        onUpdate={update}
      />

      <ProductImagesCard product={product} onUpdate={update} />

      <ProductVideosCard product={product} onUpdate={update} />

      <ProductDescriptionCard product={product} onUpdate={update} />

      <ProductTaxonomyCard
        product={product}
        categories={catalog.categories}
        filterGroups={catalog.filterGroups}
        filterOptions={catalog.filterOptions}
        loading={catalogLoading}
        onUpdate={update}
      />

      <ProductMarketsCard
        product={product}
        countries={catalog.countries}
        onUpdate={update}
      />

      <ProductRelatedProductsCard
        product={product}
        categories={catalog.categories}
        filterGroups={catalog.filterGroups}
        filterOptions={catalog.filterOptions}
        currencies={currencies}
        loading={catalogLoading}
        onUpdate={update}
      />

      <ProductLogisticsCard product={product} onUpdate={update} />

      <ProductSeoCard product={product} onUpdate={update} />

      <ProductPublicationCard product={product} onUpdate={update} />
    </div>
  );
}
