"use client";

import Image from "next/image";
import { useLocale } from "next-intl";
import { useShop } from "@/contexts/ShopContext";
import { cn } from "@/lib/utils";
import { needsUnoptimized } from "@/lib/shop/image-host";
import type { ProductColorVariant, ShopProduct } from "@/lib/shop/types";
import {
  getSwatchPresentation,
  getVariantDisplayName,
  resolveVariantImage,
  resolveVariantPrice,
  getVariantOptionKind,
} from "@/lib/shop/color-variants";
import { getEffectiveSaleMode } from "@/lib/shop/sale-mode";
import { formatShopPrice } from "@/lib/shop/format-price";

interface ProductColorThumbnailPickerProps {
  product: Pick<
    ShopProduct,
    | "sku"
    | "moq"
    | "images"
    | "imageColorIds"
    | "colorVariants"
    | "defaultColor"
    | "defaultColorName"
    | "prices"
    | "saleMode"
    | "unlimitedStock"
    | "stockQuantity"
  >;
  variants: ProductColorVariant[];
  selectedId: string | null;
  onSelect: (variantId: string) => void;
  label: string;
  className?: string;
}

/**
 * PDP color picker: square product thumbnails with the color name + price below each box.
 * Listing pages keep the circular swatches in `ColorSwatchGroup`.
 */
export function ProductColorThumbnailPicker({
  product,
  variants,
  selectedId,
  onSelect,
  label,
  className,
}: ProductColorThumbnailPickerProps) {
  const locale = useLocale();
  const { displayCurrency: currency } = useShop();
  if (variants.length === 0) return null;
  const isQuote = getEffectiveSaleMode(product) === "quote";
  const isVariation = getVariantOptionKind(product) === "variation";

  return (
    <div className={cn(className)}>
      <p className="text-sm font-medium text-oboya-blue-dark">{label}</p>
      <div
        role="radiogroup"
        aria-label={label}
        className="mt-3 flex flex-wrap gap-3"
      >
        {variants.map((variant) => {
          const selected = variant.id === selectedId;
          const name = getVariantDisplayName(variant, locale);
          const swatch = getSwatchPresentation(variant);
          const imageSrc = resolveVariantImage(product, variant);
          const price = currency
            ? resolveVariantPrice(product, variant, currency)
            : 0;
          const priceLabel = currency && !isQuote && price > 0
            ? formatShopPrice(price, currency)
            : null;

          if (isVariation) {
            return (
              <button
                key={variant.id}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={priceLabel ? `${name}, ${priceLabel}` : name}
                onClick={() => onSelect(variant.id)}
                className={cn(
                  "flex min-w-14 flex-col items-center gap-0.5 rounded-md border bg-white px-3 py-2 text-center transition-colors",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-oboya-blue focus-visible:ring-offset-2",
                  selected
                    ? "border-oboya-blue bg-oboya-blue/5 ring-1 ring-oboya-blue"
                    : "border-oboya-blue-dark/20 hover:border-oboya-blue/50"
                )}
              >
                <span className="font-semibold leading-none text-oboya-blue-dark">
                  {swatch.kind === "label" ? swatch.label : name}
                </span>
                {swatch.kind === "label" && name && name !== swatch.label ? (
                  <span className="max-w-[6rem] truncate font-body text-xs leading-tight text-muted-foreground">
                    {name}
                  </span>
                ) : null}
                {priceLabel ? (
                  <span className="font-body text-[0.65rem] leading-tight tabular-nums text-oboya-blue">
                    {priceLabel}
                  </span>
                ) : null}
              </button>
            );
          }

          return (
            <button
              key={variant.id}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={priceLabel ? `${name}, ${priceLabel}` : name}
              onClick={() => onSelect(variant.id)}
              className={cn(
                "group flex w-[5.25rem] flex-col items-center gap-1 text-center",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-oboya-blue focus-visible:ring-offset-2"
              )}
            >
              <span
                className={cn(
                  "relative block aspect-square w-full overflow-hidden rounded-md bg-oboya-soft-white ring-1 transition-shadow",
                  selected
                    ? "ring-2 ring-oboya-blue ring-offset-1"
                    : "ring-oboya-blue-dark/10 group-hover:ring-oboya-blue/40"
                )}
              >
                <Image
                  src={imageSrc}
                  alt={name}
                  fill
                  unoptimized={needsUnoptimized(imageSrc)}
                  className="object-cover"
                  sizes="84px"
                />
                {swatch.kind === "label" ? (
                  <span
                    aria-hidden
                    className="absolute bottom-1 left-1 flex size-6 items-center justify-center rounded-full border border-oboya-blue-dark/40 bg-white/90 font-semibold leading-none text-oboya-blue-dark"
                  >
                    <span className={swatch.compact ? "text-[9px]" : "text-[11px]"}>
                      {swatch.label}
                    </span>
                  </span>
                ) : null}
              </span>
              <span className="flex w-full flex-col gap-0.5">
                <span
                  className={cn(
                    "w-full truncate font-body text-xs leading-tight",
                    selected
                      ? "font-medium text-oboya-blue-dark"
                      : "text-muted-foreground group-hover:text-oboya-blue-dark"
                  )}
                >
                  {name}
                </span>
                {priceLabel ? (
                  <span
                    className={cn(
                      "w-full font-body text-[0.65rem] leading-tight tabular-nums",
                      selected
                        ? "font-medium text-oboya-blue"
                        : "text-muted-foreground group-hover:text-oboya-blue-dark"
                    )}
                  >
                    {priceLabel}
                  </span>
                ) : null}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
