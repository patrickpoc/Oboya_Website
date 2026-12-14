"use client";

import { useTranslations } from "next-intl";
import { useShop } from "@/contexts/ShopContext";
import { getStockBadgeKey, isAvailableInCountry } from "@/lib/shop/logistics-display";
import type { ShopProduct } from "@/lib/shop/types";
import { cn } from "@/lib/utils";

const TONE = {
  limitedStock: "bg-oboya-yellow-light/40 text-oboya-yellow-dark",
  stockOnRequest: "bg-oboya-blue/10 text-oboya-blue",
} as const;

const PILL = "inline-flex w-fit max-w-full items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold leading-4";

/** Stock pill; hidden when status is unknown or the product is sold on request. */
export function StockBadge({ status, isQuote }: { status?: string; isQuote: boolean }) {
  const t = useTranslations("shop");
  const key = getStockBadgeKey(status, isQuote);
  if (!key) return null;
  return (
    <span className={cn(PILL, TONE[key])}>
      <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />
      {t(`stock.${key}`)}
    </span>
  );
}

/** "Available in Brazil" / "Not available in Brazil" for the selected market. */
export function MarketAvailability({ product }: { product: Pick<ShopProduct, "enabledCountries" | "availability"> }) {
  const t = useTranslations("shop");
  const { countryCode, countries } = useShop();
  const available = isAvailableInCountry(product, countryCode);
  if (available === null) return null;
  const country = countries.find((c) => c.code === countryCode)?.name ?? countryCode ?? "";
  return (
    <span className={cn(PILL, available ? "bg-oboya-blue/10 text-oboya-blue" : "bg-oboya-orange/10 text-oboya-orange")}>
      {t(available ? "stock.availableIn" : "stock.notAvailableIn", { country })}
    </span>
  );
}
