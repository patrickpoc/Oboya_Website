"use client";

import { Clock, Factory, Headset, ShieldCheck, type LucideIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useShop } from "@/contexts/ShopContext";
import { pickLocalizedLabel } from "@/lib/shop/localized-label";

const ICONS: Record<string, LucideIcon> = {
  factory: Factory,
  shield: ShieldCheck,
  clock: Clock,
  headset: Headset,
};

export function TrustStrip() {
  const t = useTranslations("shop");
  const locale = useLocale();
  const { shopConfig } = useShop();
  const items = shopConfig.home.trust;
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="home-trust-title" className="rounded-xl bg-oboya-soft-white p-4 sm:p-6">
      <h2 id="home-trust-title" className="sr-only">
        {t("home.trustTitle")}
      </h2>
      <ul className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {items.map((item) => {
          const Icon = ICONS[item.icon] ?? Factory;
          return (
            <li key={item.id} className="flex items-start gap-3">
              <Icon className="mt-0.5 size-6 shrink-0 text-oboya-green" aria-hidden />
              <div className="min-w-0">
                <p className="text-sm leading-snug font-semibold break-words text-oboya-blue-dark [hyphens:auto]">
                  {pickLocalizedLabel(locale, t(`home.trust.${item.icon}.title`), item.titleI18n)}
                </p>
                <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
                  {pickLocalizedLabel(locale, t(`home.trust.${item.icon}.text`), item.textI18n)}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
