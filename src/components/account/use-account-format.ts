"use client";

import { useFormatter, useLocale } from "next-intl";
import { useCallback } from "react";
import { formatShopPrice } from "@/lib/shop/format-price";

/** Date/money helpers shared by account screens (locale-aware; money follows the shop formatter). */
export function useAccountFormat() {
  const f = useFormatter();
  const locale = useLocale();
  const date = useCallback(
    (iso: string | null | undefined, style: "short" | "long" = "short") => {
      if (!iso) return "";
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return "";
      return style === "long"
        ? f.dateTime(d, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
        : f.dateTime(d, { day: "numeric", month: "short", year: "numeric" });
    },
    [f]
  );
  const money = useCallback((amount: number | null | undefined, currency: string | null | undefined) =>
    amount === null || amount === undefined ? "" : formatShopPrice(amount, currency), []);
  const country = useCallback((code: string | null | undefined) => {
    if (!code) return "";
    try {
      return new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? code;
    } catch {
      return code;
    }
  }, [locale]);
  return { date, money, country };
}
