"use client";

import { useLocale, useTranslations } from "next-intl";
import { getLogisticsRows } from "@/lib/shop/logistics-display";
import type { ProductLogistics } from "@/lib/shop/product-logistics";

/** Compact "Packaging & Logistics" block; renders nothing until logistics is filled. */
export function PackagingLogistics({ logistics, className }: { logistics: ProductLogistics; className?: string }) {
  const t = useTranslations("shop");
  const locale = useLocale();
  const rows = getLogisticsRows(logistics, locale);
  if (rows.length === 0) return null;
  return (
    <section className={className}>
      <h2 className="text-sm font-semibold text-oboya-blue-dark">{t("pdp.logistics.title")}</h2>
      <dl className="mt-2 divide-y divide-border/60 rounded-lg border border-oboya-blue/15 bg-oboya-soft-white text-sm">
        {rows.map((row) => (
          <div key={row.id} className="grid grid-cols-2 gap-3 px-3 py-2">
            <dt className="text-muted-foreground">{t(`pdp.logistics.${row.id}`)}</dt>
            <dd className="min-w-0 break-words font-medium text-oboya-blue-dark">{row.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
