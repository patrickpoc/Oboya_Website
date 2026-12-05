"use client";

import { useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import {
  MediaLibraryDialog,
  type MediaLibraryItem,
} from "@/components/admin/media/MediaLibraryDialog";
import { LocalizedFieldGrid } from "@/components/admin/marketplace/LocalizedFieldGrid";
import { ColorHexField } from "@/components/admin/marketplace/ColorHexField";
import { ProductVariationOptionsEditor } from "@/components/admin/marketplace/ProductVariationOptionsEditor";
import { VariantMediaPricesSection } from "@/components/admin/marketplace/VariantMediaPricesSection";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  getMediaAssets,
  getMediaFolders,
  replaceMediaAssetsCache,
  saveMediaAsset,
} from "@/lib/cms/repositories/media-repository";
import { uploadMediaFile } from "@/lib/cms/client/upload-media";
import { FOLDER_ECOVASO_PRODUCTS } from "@/lib/cms/media-folder-ids";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import type { CmsLocale, LocalizedString } from "@/lib/cms/types";
import type { ProductColorVariant } from "@/lib/shop/types";
import {
  DEFAULT_COLOR_VARIANT_ID,
  createEmptyColorVariant,
  getFeaturedColorVariantId,
  getSwatchPresentation,
  sanitizeVariationLabel,
  usesLabelSwatches,
  normalizeLocalizedColorName,
} from "@/lib/shop/color-variants";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

interface ProductColorVariantsCardProps {
  product: CmsProduct;
  currencies: string[];
  currenciesLoading?: boolean;
  onUpdate: (patch: Partial<CmsProduct>) => void;
}

function toLocalizedString(
  value: ReturnType<typeof normalizeLocalizedColorName>
): LocalizedString {
  return {
    en: value.en ?? "",
    "pt-BR": value["pt-BR"] ?? "",
    es: value.es ?? "",
    "zh-CN": value["zh-CN"] ?? "",
  };
}

export function ProductColorVariantsCard({
  product,
  currencies,
  currenciesLoading = false,
  onUpdate,
}: ProductColorVariantsCardProps) {
  const t = useTranslations("admin.products.editor");
  const tProducts = useTranslations("admin.products");
  const imageUploadRef = useRef<HTMLInputElement>(null);
  const [uploadVariantId, setUploadVariantId] = useState<string | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryVariantId, setLibraryVariantId] = useState<string | null>(null);
  const [libraryTick, setLibraryTick] = useState(0);

  const variants = product.colorVariants ?? [];
  const defaultColorName = toLocalizedString(
    normalizeLocalizedColorName(product.defaultColorName)
  );

  const refreshLibrary = async () => {
    try {
      const response = await fetch("/api/cms/media?limit=80&offset=0");
      if (!response.ok) return;
      const data = (await response.json()) as { assets?: { id: string }[] };
      if (data.assets) {
        replaceMediaAssetsCache(
          data.assets as Parameters<typeof replaceMediaAssetsCache>[0]
        );
        setLibraryTick((n) => n + 1);
      }
    } catch {
      // Keep local cache.
    }
  };

  const folderNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const folder of getMediaFolders()) {
      map.set(folder.id, folder.name);
    }
    return map;
  }, []);

  const mediaLibraryImages = useMemo<MediaLibraryItem[]>(
    () =>
      getMediaAssets()
        .filter((asset) => asset.type === "image")
        .map((asset) => ({
          id: asset.id,
          name: asset.name,
          url: asset.url,
          type: asset.type,
          tags: asset.tags,
          folder: asset.folder,
          folderName: folderNameById.get(asset.folder),
        })),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- libraryTick busts the module-level media cache
    [folderNameById, libraryTick]
  );

  const [pendingLabelMode, setPendingLabelMode] = useState(false);
  const labelMode =
    variants.length > 0
      ? usesLabelSwatches({ colorVariants: variants })
      : pendingLabelMode;

  const setSwatchMode = (mode: "color" | "label") => {
    setPendingLabelMode(mode === "label");
    setVariants(
      variants.map((variant) => {
        const { swatchType: _type, ...rest } = variant;
        void _type;
        // Labels stay in form state (hidden) when switching back to color; normalized on save.
        return mode === "label"
          ? { ...rest, swatchType: "label", swatchLabel: sanitizeVariationLabel(variant.swatchLabel) }
          : rest;
      })
    );
  };

  const featuredColorId = getFeaturedColorVariantId(product);

  const setVariants = (
    next: ProductColorVariant[],
    extra: Partial<CmsProduct> = {}
  ) => {
    onUpdate({
      colorVariants: next.map((variant, index) => ({
        ...variant,
        sortOrder: index,
      })),
      ...extra,
    });
  };

  const updateVariant = (
    id: string,
    patch: Partial<ProductColorVariant>
  ) => {
    const renamedFeatured =
      patch.id && patch.id !== id && product.featuredColorId === id
        ? { featuredColorId: patch.id }
        : {};
    setVariants(
      variants.map((variant) =>
        variant.id === id ? { ...variant, ...patch } : variant
      ),
      renamedFeatured
    );
  };

  const addVariant = () => {
    setVariants([
      ...variants,
      createEmptyColorVariant(
        variants.length,
        currencies,
        "",
        labelMode ? "variation" : "color"
      ),
    ]);
  };

  const removeVariant = (id: string) => {
    setVariants(
      variants.filter((variant) => variant.id !== id),
      product.featuredColorId === id ? { featuredColorId: "" } : {}
    );
  };

  const featuredToggle = (colorId: string) => {
    if (variants.length === 0) return null;
    const checked = featuredColorId === colorId;
    return (
      <label className="ml-auto flex shrink-0 cursor-pointer items-center gap-2 text-xs font-medium text-oboya-blue-dark">
        <input
          type="radio"
          name={`featured-color-${product.id || "new"}`}
          checked={checked}
          onChange={() =>
            onUpdate({
              featuredColorId: colorId === DEFAULT_COLOR_VARIANT_ID ? "" : colorId,
            })
          }
          className="size-4 accent-oboya-green"
        />
        {checked ? (
          <span className="rounded-full bg-oboya-green/15 px-2 py-0.5 text-oboya-green">
            {t("featuredColorBadge")}
          </span>
        ) : (
          <span className="text-muted-foreground">{t("featuredColor")}</span>
        )}
      </label>
    );
  };

  const moveVariant = (id: string, direction: -1 | 1) => {
    const index = variants.findIndex((variant) => variant.id === id);
    if (index < 0) return;
    const target = index + direction;
    if (target < 0 || target >= variants.length) return;
    const next = [...variants];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    setVariants(next);
  };

  const openImageUpload = (variantId: string) => {
    setUploadVariantId(variantId);
    requestAnimationFrame(() => imageUploadRef.current?.click());
  };

  const openMediaLibrary = (variantId: string) => {
    setLibraryVariantId(variantId);
    void refreshLibrary().then(() => setLibraryOpen(true));
  };

  const uploadImage = (variantId: string, file: File) => {
    void (async () => {
      try {
        const asset = await uploadMediaFile(file, {
          folder: FOLDER_ECOVASO_PRODUCTS,
        });
        saveMediaAsset(asset);
        updateVariant(variantId, { image: asset.url });
        toast.success(t("variantImageUploaded"));
      } catch (error) {
        toast.error(error instanceof Error ? error.message : tProducts("uploadFailed"));
      }
    })();
  };

  return (
    <Card>
      <CardHeader className="pb-4">
        <CardTitle>{t(labelMode ? "variationsTitle" : "colorsTitle")}</CardTitle>
        <CardDescription>
          {t(labelMode ? "variationsDescription" : "colorsDescription")}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <input
          ref={imageUploadRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            const variantId = uploadVariantId;
            event.target.value = "";
            setUploadVariantId(null);
            if (file && variantId) uploadImage(variantId, file);
          }}
        />

        <div className="space-y-1.5">
          <Label id="swatch-mode-label">{t("swatchMode")}</Label>
          <div
            role="radiogroup"
            aria-labelledby="swatch-mode-label"
            className="inline-flex rounded-lg border border-border/70 p-0.5"
          >
            {(["color", "label"] as const).map((mode) => {
              const active = (mode === "label") === labelMode;
              return (
                <button
                  key={mode}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setSwatchMode(mode)}
                  className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                    active
                      ? "bg-oboya-blue text-white"
                      : "text-oboya-blue-dark hover:bg-muted"
                  }`}
                >
                  {t(mode === "label" ? "swatchModeLabel" : "swatchModeColor")}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">
            {t(labelMode ? "swatchModeLabelHint" : "swatchModeColorHint")}
          </p>
        </div>

        {labelMode ? (
          <ProductVariationOptionsEditor
            product={product}
            variants={variants}
            currencies={currencies}
            currenciesLoading={currenciesLoading}
            onUpdateProduct={onUpdate}
            updateVariant={updateVariant}
            addVariant={addVariant}
            removeVariant={removeVariant}
            moveVariant={moveVariant}
            renderFeatured={featuredToggle}
            onUpload={openImageUpload}
            onLibrary={openMediaLibrary}
          />
        ) : (
          <>
            <div className="rounded-xl border border-oboya-blue/20 bg-oboya-blue/[0.03] p-4">
              <div className="mb-3 flex items-center gap-2">
                <span
                  className="size-8 shrink-0 rounded-full border border-border/70 shadow-sm"
                  style={{
                    backgroundColor: /^#[0-9A-Fa-f]{6}$/.test(product.defaultColor)
                      ? product.defaultColor
                      : "#888888",
                  }}
                  aria-hidden
                />
                <div>
                  <p className="text-sm font-semibold text-oboya-blue-dark">
                    {t("defaultProductColor")}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {t("defaultProductColorHint")}
                  </p>
                </div>
                {featuredToggle(DEFAULT_COLOR_VARIANT_ID)}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="default-color-hex">{t("swatchColor")}</Label>
                  <ColorHexField
                    id="default-color-hex"
                    value={product.defaultColor ?? ""}
                    onChange={(next) => onUpdate({ defaultColor: next })}
                    fallback="#000000"
                    placeholder="#000000"
                  />
                </div>
              </div>

              <div className="mt-4">
                <LocalizedFieldGrid
                  label={t("defaultColorName")}
                  value={defaultColorName}
                  onChange={(locale: CmsLocale, nextValue: string) => {
                    const next = { ...defaultColorName, [locale]: nextValue };
                    onUpdate({
                      defaultColorName: next,
                    });
                  }}
                  placeholder={t("defaultColorNamePlaceholder")}
                />
                <p className="mt-2 text-xs text-muted-foreground">
                  {t("defaultColorSku", { sku: product.sku || "—" })}
                </p>
              </div>
            </div>

            {variants.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border/70 bg-muted/20 px-4 py-6 text-center text-sm text-muted-foreground">
                {t("noAdditionalColors")}
              </p>
            ) : (
              <div className="space-y-4">
                <div>
                  <p className="text-sm font-medium text-oboya-blue-dark">
                    {t("additionalColors")}
                  </p>
                  <p className="text-xs text-muted-foreground">{t("featuredColorHint")}</p>
                </div>
                {variants.map((variant, index) => {
                  const nameI18n = toLocalizedString(
                    normalizeLocalizedColorName(variant.nameI18n, variant.name)
                  );
                  return (
                    <div
                      key={variant.id}
                      className="rounded-xl border border-border/60 bg-muted/20 p-4"
                    >
                      <div className="mb-3 flex items-center gap-2">
                        <p className="min-w-0 truncate text-sm font-semibold text-oboya-blue-dark">
                          {variant.name || t("colorFallback")}
                        </p>
                        {featuredToggle(variant.id)}
                      </div>
                      <div className="flex flex-wrap items-start gap-4">
                        <div className="flex items-center gap-2 pt-1">
                          {(() => {
                            const swatch = getSwatchPresentation(variant);
                            return (
                              <span
                                className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border/70 text-xs font-semibold leading-none text-oboya-blue-dark"
                                style={
                                  swatch.kind === "color"
                                    ? { backgroundColor: swatch.color }
                                    : undefined
                                }
                                aria-hidden
                              >
                                {swatch.kind === "label" ? swatch.label : null}
                              </span>
                            );
                          })()}
                          <div className="flex flex-col gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              disabled={index === 0}
                              onClick={() => moveVariant(variant.id, -1)}
                              aria-label={t("moveColorUp")}
                            >
                              <ArrowUp className="size-4" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              disabled={index === variants.length - 1}
                              onClick={() => moveVariant(variant.id, 1)}
                              aria-label={t("moveColorDown")}
                            >
                              <ArrowDown className="size-4" />
                            </Button>
                          </div>
                        </div>

                        <div className="min-w-0 flex-1 space-y-3">
                          <div className="grid gap-3 sm:grid-cols-2">
                            <div className="space-y-3">
                              <div className="space-y-1.5">
                                <Label htmlFor={`color-sku-${variant.id}`}>{t("sku")}</Label>
                                <Input
                                  id={`color-sku-${variant.id}`}
                                  value={variant.sku ?? ""}
                                  onChange={(event) =>
                                    updateVariant(variant.id, {
                                      sku: event.target.value,
                                    })
                                  }
                                  onBlur={() => {
                                    const trimmed = (variant.sku ?? "").trim();
                                    if (trimmed && trimmed !== variant.id) {
                                      updateVariant(variant.id, { id: trimmed, sku: trimmed });
                                    }
                                  }}
                                  placeholder={`${product.sku || "SKU"}-COLOR`}
                                />
                              </div>
                              <div className="space-y-1.5">
                                <Label htmlFor={`color-moq-${variant.id}`}>{t("moq")}</Label>
                                <Input
                                  id={`color-moq-${variant.id}`}
                                  type="number"
                                  min={1}
                                  step={1}
                                  value={variant.moq ?? 1}
                                  onChange={(event) =>
                                    updateVariant(variant.id, {
                                      moq: Math.max(1, Math.floor(Number(event.target.value) || 1)),
                                    })
                                  }
                                />
                              </div>
                            </div>
                            <div className="space-y-1.5">
                              <Label htmlFor={`color-hex-${variant.id}`}>
                                {t("swatchColor")}
                              </Label>
                              <ColorHexField
                                id={`color-hex-${variant.id}`}
                                value={variant.color}
                                onChange={(next) =>
                                  updateVariant(variant.id, { color: next })
                                }
                                fallback="#4DAF4E"
                                placeholder="#4DAF4E"
                              />
                            </div>
                          </div>
                        </div>

                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="text-destructive hover:text-destructive"
                          onClick={() => removeVariant(variant.id)}
                          aria-label={t("removeColor", { name: variant.name || t("colorFallback") })}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>

                      <div className="mt-4">
                        <LocalizedFieldGrid
                          label={t("colorName")}
                          value={nameI18n}
                          onChange={(locale: CmsLocale, nextValue: string) => {
                            const next = { ...nameI18n, [locale]: nextValue };
                            updateVariant(variant.id, {
                              nameI18n: next,
                              name: next.en || nextValue,
                            });
                          }}
                          placeholder={t("colorNamePlaceholder")}
                        />
                      </div>

                      <VariantMediaPricesSection
                        variant={variant}
                        product={product}
                        currencies={currencies}
                        currenciesLoading={currenciesLoading}
                        alt={variant.name || t("colorVariantAlt")}
                        onUpdate={updateVariant}
                        onUpload={openImageUpload}
                        onLibrary={openMediaLibrary}
                      />
                    </div>
                  );
                })}
              </div>
            )}

            <Button type="button" variant="outline" onClick={addVariant}>
              <Plus className="size-4" />
              {t("addColor")}
            </Button>

          </>
        )}

        {libraryOpen ? (
          <MediaLibraryDialog
            items={mediaLibraryImages}
            selected={
              libraryVariantId
                ? variants.find((variant) => variant.id === libraryVariantId)
                    ?.image
                : undefined
            }
            onClose={() => {
              setLibraryOpen(false);
              setLibraryVariantId(null);
            }}
            onSelect={(url) => {
              if (libraryVariantId) {
                updateVariant(libraryVariantId, { image: url });
              }
              setLibraryOpen(false);
              setLibraryVariantId(null);
            }}
            defaultFolderId={FOLDER_ECOVASO_PRODUCTS}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}
