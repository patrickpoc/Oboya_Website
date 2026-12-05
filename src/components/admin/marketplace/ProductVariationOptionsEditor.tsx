"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { LocalizedFieldGrid } from "@/components/admin/marketplace/LocalizedFieldGrid";
import { VariantMediaPricesSection } from "@/components/admin/marketplace/VariantMediaPricesSection";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import type { CmsLocale, LocalizedString } from "@/lib/cms/types";
import type { ProductColorVariant } from "@/lib/shop/types";
import {
  DEFAULT_COLOR_VARIANT_ID,
  normalizeLocalizedColorName,
  normalizeSwatchLabel,
  sanitizeVariationLabel,
} from "@/lib/shop/color-variants";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

interface ProductVariationOptionsEditorProps {
  product: CmsProduct;
  variants: ProductColorVariant[];
  currencies: string[];
  currenciesLoading: boolean;
  onUpdateProduct: (patch: Partial<CmsProduct>) => void;
  updateVariant: (id: string, patch: Partial<ProductColorVariant>) => void;
  addVariant: () => void;
  removeVariant: (id: string) => void;
  moveVariant: (id: string, direction: -1 | 1) => void;
  renderFeatured: (id: string) => ReactNode;
  onUpload: (id: string) => void;
  onLibrary: (id: string) => void;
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

function LabelDot({ label }: { label: string }) {
  return (
    <span
      className="flex size-8 shrink-0 items-center justify-center rounded-full border border-oboya-blue-dark/40 bg-transparent text-xs font-semibold leading-none text-oboya-blue-dark"
      aria-hidden
    >
      {label}
    </span>
  );
}

/** Variation mode (size / letter / number): labels instead of colors, no hex or eyedropper. */
export function ProductVariationOptionsEditor({
  product,
  variants,
  currencies,
  currenciesLoading,
  onUpdateProduct,
  updateVariant,
  addVariant,
  removeVariant,
  moveVariant,
  renderFeatured,
  onUpload,
  onLibrary,
}: ProductVariationOptionsEditorProps) {
  const t = useTranslations("admin.products.editor");
  const defaultName = toLocalizedString(
    normalizeLocalizedColorName(product.defaultColorName)
  );
  const defaultLabel =
    sanitizeVariationLabel(product.defaultSwatchLabel) ||
    sanitizeVariationLabel(normalizeSwatchLabel(defaultName.en));

  return (
    <>
      <div className="rounded-xl border border-oboya-blue/20 bg-oboya-blue/[0.03] p-4">
        <div className="mb-3 flex items-center gap-2">
          <LabelDot label={defaultLabel} />
          <div>
            <p className="text-sm font-semibold text-oboya-blue-dark">
              {t("defaultVariation")}
            </p>
            <p className="text-xs text-muted-foreground">{t("defaultVariationHint")}</p>
          </div>
          {renderFeatured(DEFAULT_COLOR_VARIANT_ID)}
        </div>

        <LocalizedFieldGrid
          label={t("defaultVariationName")}
          value={defaultName}
          onChange={(locale: CmsLocale, nextValue: string) =>
            onUpdateProduct({ defaultColorName: { ...defaultName, [locale]: nextValue } })
          }
          placeholder={t("defaultVariationNamePlaceholder")}
        />
        <div className="mt-3 space-y-1.5">
          <Label htmlFor="default-variation-label">{t("defaultVariationLabel")}</Label>
          <Input
            id="default-variation-label"
            value={product.defaultSwatchLabel ?? ""}
            maxLength={2}
            onChange={(event) =>
              onUpdateProduct({ defaultSwatchLabel: sanitizeVariationLabel(event.target.value) })
            }
            placeholder={defaultLabel || t("variationLabelPlaceholder")}
            className="w-24"
          />
          <p className="text-xs text-muted-foreground">{t("variationLabelHint")}</p>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          {t("defaultVariationSku", { sku: product.sku || "—" })}
        </p>
      </div>

      {variants.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border/70 bg-muted/20 px-4 py-6 text-center text-sm text-muted-foreground">
          {t("noAdditionalVariations")}
        </p>
      ) : (
        <div className="space-y-4">
          <div>
            <p className="text-sm font-medium text-oboya-blue-dark">
              {t("additionalVariations")}
            </p>
            <p className="text-xs text-muted-foreground">{t("featuredVariationHint")}</p>
          </div>
          {variants.map((variant, index) => {
            const nameI18n = toLocalizedString(
              normalizeLocalizedColorName(variant.nameI18n, variant.name)
            );
            const fallbackName = variant.name || t("variationFallback");
            return (
              <div
                key={variant.id}
                className="rounded-xl border border-border/60 bg-muted/20 p-4"
              >
                <div className="mb-3 flex items-center gap-2">
                  <p className="min-w-0 truncate text-sm font-semibold text-oboya-blue-dark">
                    {fallbackName}
                  </p>
                  {renderFeatured(variant.id)}
                </div>
                <div className="flex flex-wrap items-start gap-4">
                  <div className="flex items-center gap-2 pt-1">
                    <LabelDot label={sanitizeVariationLabel(variant.swatchLabel)} />
                    <div className="flex flex-col gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        disabled={index === 0}
                        onClick={() => moveVariant(variant.id, -1)}
                        aria-label={t("moveVariationUp")}
                      >
                        <ArrowUp className="size-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        disabled={index === variants.length - 1}
                        onClick={() => moveVariant(variant.id, 1)}
                        aria-label={t("moveVariationDown")}
                      >
                        <ArrowDown className="size-4" />
                      </Button>
                    </div>
                  </div>

                  <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label htmlFor={`variation-label-${variant.id}`}>{t("variationLabel")}</Label>
                      <Input
                        id={`variation-label-${variant.id}`}
                        value={variant.swatchLabel ?? ""}
                        maxLength={2}
                        onChange={(event) =>
                          updateVariant(variant.id, {
                            swatchLabel: sanitizeVariationLabel(event.target.value),
                          })
                        }
                        placeholder={t("variationLabelPlaceholder")}
                        className="w-24"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`variation-sku-${variant.id}`}>{t("sku")}</Label>
                      <Input
                        id={`variation-sku-${variant.id}`}
                        value={variant.sku ?? ""}
                        onChange={(event) =>
                          updateVariant(variant.id, { sku: event.target.value })
                        }
                        onBlur={() => {
                          const trimmed = (variant.sku ?? "").trim();
                          if (trimmed && trimmed !== variant.id) {
                            updateVariant(variant.id, { id: trimmed, sku: trimmed });
                          }
                        }}
                        placeholder={`${product.sku || "SKU"}-${variant.swatchLabel || "M"}`}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`variation-moq-${variant.id}`}>{t("moq")}</Label>
                      <Input
                        id={`variation-moq-${variant.id}`}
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

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="text-destructive hover:text-destructive"
                    onClick={() => removeVariant(variant.id)}
                    aria-label={t("removeVariation", { name: fallbackName })}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>

                <div className="mt-4">
                  <LocalizedFieldGrid
                    label={t("variationName")}
                    value={nameI18n}
                    onChange={(locale: CmsLocale, nextValue: string) => {
                      const next = { ...nameI18n, [locale]: nextValue };
                      updateVariant(variant.id, { nameI18n: next, name: next.en || nextValue });
                    }}
                    placeholder={t("variationNamePlaceholder")}
                  />
                </div>

                <VariantMediaPricesSection
                  variant={variant}
                  product={product}
                  currencies={currencies}
                  currenciesLoading={currenciesLoading}
                  alt={fallbackName}
                  onUpdate={updateVariant}
                  onUpload={onUpload}
                  onLibrary={onLibrary}
                />
              </div>
            );
          })}
        </div>
      )}

      <Button type="button" variant="outline" onClick={addVariant}>
        <Plus className="size-4" />
        {t("addVariation")}
      </Button>
    </>
  );
}
