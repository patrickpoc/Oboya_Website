"use client";

import Image from "next/image";
import { ImageIcon, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import type { ProductColorVariant } from "@/lib/shop/types";
import { useTranslations } from "next-intl";

interface VariantMediaPricesSectionProps {
  variant: ProductColorVariant;
  product: CmsProduct;
  currencies: string[];
  currenciesLoading: boolean;
  alt: string;
  onUpdate: (id: string, patch: Partial<ProductColorVariant>) => void;
  onUpload: (id: string) => void;
  onLibrary: (id: string) => void;
}

/** Image + per-currency prices of one variant; shared by color and variation editors. */
export function VariantMediaPricesSection({
  variant,
  product,
  currencies,
  currenciesLoading,
  alt,
  onUpdate,
  onUpload,
  onLibrary,
}: VariantMediaPricesSectionProps) {
  const t = useTranslations("admin.products.editor");
  const tProducts = useTranslations("admin.products");
  return (
    <div className="mt-4 grid gap-4 lg:grid-cols-[11rem_1fr]">
      <div className="space-y-2">
        <Label>{t("productImage")}</Label>
        <div className="relative aspect-[4/3] overflow-hidden rounded-lg border border-border/60 bg-white">
          {variant.image ? (
            <Image
              src={variant.image}
              alt={alt}
              fill
              unoptimized
              className="object-cover"
              sizes="176px"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-muted-foreground">
              <ImageIcon className="size-8" />
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onUpload(variant.id)}
          >
            <Upload className="size-3.5" />
            {tProducts("upload")}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onLibrary(variant.id)}
          >
            {tProducts("library")}
          </Button>
        </div>
        <Input
          value={variant.image}
          onChange={(event) =>
            onUpdate(variant.id, {
              image: event.target.value,
            })
          }
          placeholder={t("imageUrl")}
          className="text-xs"
        />
      </div>

      <div className="space-y-2">
        <Label>{t("prices")}</Label>
        {product.saleMode === "quote" ? (
          <p className="text-xs text-muted-foreground">{t("quoteModeNote")}</p>
        ) : currenciesLoading ? (
          <p className="text-sm text-muted-foreground">
            {t("loadingCurrencies")}
          </p>
        ) : currencies.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t("configureCurrencies")}
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {currencies.map((currency) => (
              <div key={currency} className="space-y-1.5">
                <Label
                  htmlFor={`variant-price-${variant.id}-${currency}`}
                >
                  {currency}
                </Label>
                <Input
                  id={`variant-price-${variant.id}-${currency}`}
                  type="number"
                  min={0}
                  step="0.001"
                  value={variant.prices[currency] ?? ""}
                  onChange={(event) => {
                    const value = event.target.value;
                    const nextPrices = { ...variant.prices };
                    if (value.trim() === "") {
                      delete nextPrices[currency];
                    } else {
                      nextPrices[currency] = Number(value);
                    }
                    onUpdate(variant.id, {
                      prices: nextPrices,
                    });
                  }}
                  placeholder="0"
                />
              </div>
            ))}
          </div>
        )}
        {product.saleMode === "quote" ? null : (
          <p className="text-xs text-muted-foreground">
            {t("variantPriceFallback")}
          </p>
        )}
      </div>
    </div>
  );
}
