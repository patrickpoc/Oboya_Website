"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { clampQuantity } from "@/lib/shop/quantity";
import { cn } from "@/lib/utils";

const spinnerHidden =
  "[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

interface QuantityInputProps {
  value: number;
  onChange: (value: number) => void;
  moq?: number;
  /** Upper bound (defaults to the global maximum). */
  max?: number;
  size?: "sm" | "md";
  showQuickIncrements?: boolean;
  id?: string;
  className?: string;
}

export function QuantityInput({
  value,
  onChange,
  moq = 1,
  max,
  size = "md",
  showQuickIncrements = false,
  id,
  className,
}: QuantityInputProps) {
  const t = useTranslations("shop");
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- resync the text draft when the committed quantity changes
    setDraft(String(value));
  }, [value]);

  const commitDraft = (raw: string) => {
    const parsed = Number.parseInt(raw, 10);
    const next = clampQuantity(Number.isNaN(parsed) ? moq : parsed, moq, max);
    onChange(next);
    setDraft(String(next));
  };

  const adjust = (delta: number) => {
    onChange(clampQuantity(value + delta, moq, max));
  };

  const buttonSize =
    size === "sm"
      ? "size-10 text-base lg:size-6 lg:text-xs"
      : "min-h-11 min-w-11 text-base sm:size-8 sm:text-sm";
  const inputSize =
    size === "sm"
      ? "h-10 w-16 text-base lg:h-7 lg:w-14 lg:text-xs"
      : "h-11 w-20 text-base sm:h-8 sm:w-16 sm:text-sm";

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => adjust(-1)}
          disabled={value <= moq}
          className={cn(
            buttonSize,
            "shrink-0 rounded-md border border-border leading-none hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
          )}
          aria-label={t("decreaseQuantity")}
        >
          −
        </button>
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          min={moq}
          max={max ?? 999999}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => commitDraft(draft)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commitDraft(draft);
            }
          }}
          className={cn(spinnerHidden, inputSize, "px-1 text-center")}
        />
        <button
          type="button"
          onClick={() => adjust(1)}
          className={cn(
            buttonSize,
            "shrink-0 rounded-md border border-border leading-none hover:bg-muted"
          )}
          aria-label={t("increaseQuantity")}
        >
          +
        </button>
      </div>

      {showQuickIncrements && (
        <div className="flex flex-wrap gap-1.5">
          {[100, 1000, 10000].map((increment) => (
            <button
              key={increment}
              type="button"
              onClick={() => adjust(increment)}
              className="min-h-9 rounded-full border border-border px-3 py-1 text-xs font-medium text-oboya-blue-dark hover:bg-muted"
            >
              +{increment.toLocaleString()}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
