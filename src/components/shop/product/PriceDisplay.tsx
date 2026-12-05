import { formatShopPrice } from "@/lib/shop/format-price";
import { splitPrice } from "@/lib/shop/price-display";
import { cn } from "@/lib/utils";

export { splitPrice };

interface PriceDisplayProps {
  amount: number;
  currency: string;
  size?: "sm" | "lg";
  className?: string;
}

/** Formatted price with smaller decimals. */
export function PriceDisplay({ amount, currency, size = "sm", className }: PriceDisplayProps) {
  const { integer, decimals, suffix } = splitPrice(formatShopPrice(amount, currency));
  const large = size === "lg";
  return (
    <span
      className={cn(
        "font-semibold tabular-nums text-oboya-blue-dark",
        large ? "text-3xl" : "text-base",
        className
      )}
    >
      {integer}
      <span className={cn("align-baseline", large ? "text-base" : "text-xs")}>
        {decimals}
        {suffix}
      </span>
    </span>
  );
}
