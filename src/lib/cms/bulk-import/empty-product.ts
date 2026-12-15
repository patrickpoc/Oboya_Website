import type { CmsProduct } from "@/lib/cms/repositories/product-repository";

/** Server/client-safe empty product seed (mirrors ProductEditorForm helper). */
export function createEmptyImportProduct(seed?: {
  id?: string;
  sku?: string;
  categoryId?: string;
  subcategoryId?: string;
}): CmsProduct {
  const sku = (seed?.sku ?? seed?.id ?? "").trim();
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
    stockStatus: "in_stock",
    saleMode: "stock",
    boost: 0,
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
