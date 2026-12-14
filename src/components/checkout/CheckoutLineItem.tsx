"use client";

import Image from "next/image";
import { Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { RfqBadge } from "@/components/shop/product/RfqBadge";
import { QuantityInput } from "@/components/shop/QuantityInput";
import { useShop } from "@/contexts/ShopContext";
import { formatShopPrice } from "@/lib/shop/format-price";
import { lineQuantityBounds } from "@/lib/shop/quantity";
import { useProductName } from "@/lib/shop/use-product-name";

const FALLBACK_IMAGE = "/assets/homepage/greenhouse-technology.webp";

export function CheckoutLineItem({
  productId,
  variantId,
  variantName,
  quantity,
  unitPrice,
  unavailable = false,
  currency,
  image,
  sku,
  sample = false,
  onToggleSample,
  onUpdateQuantity,
  onRemove,
}: {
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
  onToggleSample?: (sample: boolean) => void;
  onUpdateQuantity: (quantity: number) => void;
  onRemove: () => void;
}) {
  const t = useTranslations("checkout");
  const tShop = useTranslations("shop");
  const getProductName = useProductName();
  const { getProductById } = useShop();
  const product = getProductById(productId);
  const { moq, max } = lineQuantityBounds(product, variantId, sample);
  const imageSrc = image || product?.images[0] || FALLBACK_IMAGE;

  return (
    <article className="grid grid-cols-[6rem_minmax(0,1fr)] items-center gap-x-3 gap-y-3 border-b border-border/50 py-4 last:border-b-0 sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:gap-x-4 md:grid-cols-[9.5rem_minmax(0,1fr)_auto_auto]">
      <div className="relative h-20 w-24 sm:h-24 sm:w-[7.5rem] md:h-32 md:w-[9.5rem]">
        <Image
          src={imageSrc}
          alt={getProductName(product ?? productId)}
          fill
          unoptimized
          className="object-contain p-1"
          sizes="152px"
        />
      </div>
      <div className="min-w-0">
        <h3 className="text-sm leading-snug font-semibold break-words text-oboya-blue-dark sm:text-base">
          {getProductName(product ?? productId)}
        </h3>
        <p className="text-xs text-oboya-blue-dark/60">{sku}</p>
        {variantName ? (
          <p className="text-xs text-oboya-blue-dark/80">
            {t("color")}: {variantName}
          </p>
        ) : null}
        {sample ? (
          <p className="text-xs font-semibold text-oboya-orange">{tShop("sampleBadge")}</p>
        ) : (
          <p className="text-xs text-oboya-green">{t("moq", { count: moq })}</p>
        )}
        {onToggleSample ? (
          <label className="mt-1 flex min-h-11 items-center gap-2 text-xs text-oboya-blue-dark/80 sm:min-h-0">
            <input
              type="checkbox"
              checked={sample}
              onChange={(event) => onToggleSample(event.target.checked)}
              className="size-5 shrink-0 accent-oboya-blue-dark sm:size-4"
            />
            {tShop("requestSample")}
          </label>
        ) : null}
        {unavailable ? (
          <p className="mt-1 text-sm font-medium text-oboya-orange">
            {t("unavailableInCurrency", { currency })}
          </p>
        ) : unitPrice === null ? (
          <RfqBadge size="compact" className="mt-1" />
        ) : (
          <p className="mt-1 text-sm text-oboya-blue-dark">
            <span className="font-semibold">{formatShopPrice(unitPrice, currency)}</span>{" "}
            <span className="text-[11px] text-oboya-blue-dark/50">{t("unitPrice")}</span>
          </p>
        )}
      </div>
      <div className="col-span-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 md:contents">
        <QuantityInput
          value={quantity}
          onChange={onUpdateQuantity}
          moq={moq}
          max={max}
          size="md"
          className="md:justify-self-end"
        />
        <div className="ml-auto flex items-center gap-1 md:justify-self-end">
          <p className="text-right">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-oboya-blue-dark/45">
              {t("lineSubtotal")}
            </span>
            {unavailable ? (
              <span className="text-sm font-medium text-oboya-blue-dark/70">—</span>
            ) : unitPrice === null ? (
              <span className="text-sm font-medium text-oboya-blue-dark/70">
                {t("pricePending")}
              </span>
            ) : (
              <span className="text-xl font-semibold leading-tight tabular-nums text-oboya-blue-dark">
                {formatShopPrice(unitPrice * quantity, currency)}
              </span>
            )}
          </p>
          <button
            type="button"
            onClick={onRemove}
            className="inline-flex size-11 items-center justify-center rounded-full text-oboya-blue-dark/50 hover:bg-oboya-soft-white hover:text-oboya-orange"
            aria-label={t("remove")}
          >
            <Trash2 className="size-4" aria-hidden />
          </button>
        </div>
      </div>
    </article>
  );
}
