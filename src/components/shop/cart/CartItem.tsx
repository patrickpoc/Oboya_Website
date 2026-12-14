"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { useShop } from "@/contexts/ShopContext";
import { useProductName } from "@/lib/shop/use-product-name";
import { lineQuantityBounds } from "@/lib/shop/quantity";
import { formatShopPrice } from "@/lib/shop/format-price";
import { getVariantOptionKind } from "@/lib/shop/color-variants";
import { RfqBadge } from "@/components/shop/product/RfqBadge";
import { QuantityInput } from "@/components/shop/QuantityInput";

const FALLBACK_IMAGE = "/assets/homepage/greenhouse-technology.webp";

interface CartItemProps {
  productId: string;
  variantId?: string | null;
  variantName?: string | null;
  quantity: number;
  unitPrice: number | null;
  unavailable?: boolean;
  currency: string;
  image: string;
  sku: string;
  sample?: boolean;
  onUpdateQuantity: (quantity: number) => void;
  onRemove: () => void;
}

export function CartItemRow({
  productId,
  variantId = null,
  variantName,
  quantity,
  unitPrice,
  unavailable = false,
  currency,
  image,
  sku,
  sample = false,
  onUpdateQuantity,
  onRemove,
}: CartItemProps) {
  const t = useTranslations("shop");
  const getProductName = useProductName();
  const { getProductById } = useShop();
  const product = getProductById(productId);
  const { moq, max } = lineQuantityBounds(product, variantId, sample);
  const imageSrc = image || product?.images[0] || FALLBACK_IMAGE;

  return (
    <article className="flex gap-3 border-b border-border/40 py-3 last:border-0">
      <div className="relative size-14 shrink-0 overflow-hidden rounded-md bg-oboya-soft-white">
        <Image
          src={imageSrc}
          alt={getProductName(product ?? productId)}
          fill
          unoptimized
          className="object-cover"
          sizes="56px"
        />
      </div>
      <div className="min-w-0 flex-1">
        <h4 className="line-clamp-2 text-sm leading-snug font-medium break-words text-oboya-blue-dark">
          {getProductName(product ?? productId)}
        </h4>
        <p className="text-[11px] text-muted-foreground">{sku}</p>
        {variantName ? (
          <p className="text-[11px] text-oboya-blue-dark/80">
            {t(product && getVariantOptionKind(product) === "variation" ? "variationLabel" : "colorLabel")}: {variantName}
          </p>
        ) : null}
        {sample ? (
          <p className="text-[10px] font-semibold text-oboya-orange">{t("sampleBadge")}</p>
        ) : (
          <p className="text-[10px] text-oboya-green">{t("moq", { count: moq })}</p>
        )}
        {unavailable ? (
          <p className="mt-1 text-xs font-medium text-oboya-orange">
            {t("unavailableInCurrency", { currency })}
          </p>
        ) : unitPrice === null ? (
          <RfqBadge size="compact" className="mt-1" />
        ) : (
          <p className="mt-1 text-xs font-medium text-oboya-blue-dark">
            {formatShopPrice(unitPrice * quantity, currency)}
          </p>
        )}
        <div className="mt-2 flex items-end justify-between gap-2">
          <QuantityInput
            value={quantity}
            onChange={onUpdateQuantity}
            moq={moq}
            max={max}
            size="sm"
          />
          <button
            type="button"
            onClick={onRemove}
            className="inline-flex min-h-11 shrink-0 items-center px-1 text-xs text-muted-foreground hover:text-oboya-green lg:min-h-0 lg:pb-1 lg:text-[11px]"
          >
            {t("remove")}
          </button>
        </div>
      </div>
    </article>
  );
}
