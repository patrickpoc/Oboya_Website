"use client";

import { useLocale, useTranslations } from "next-intl";
import { LayoutGrid } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { CategoryIcon } from "@/components/shop/CategoryIcon";
import { SUBTITLE_CLASS } from "@/components/ui/typography";
import { useShop } from "@/contexts/ShopContext";
import { entityPublicKey } from "@/lib/shop/filter-groups";
import { pickLocalizedLabel } from "@/lib/shop/localized-label";

const TILE =
  "flex min-h-24 w-32 shrink-0 snap-start flex-col items-center justify-center gap-2 rounded-xl bg-oboya-blue-dark px-2 py-3 text-center text-[13px] leading-snug font-medium text-white transition-colors hover:bg-oboya-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oboya-green lg:w-auto lg:text-sm";

export function DepartmentStrip() {
  const t = useTranslations("shop");
  const locale = useLocale();
  const { categories } = useShop();
  if (categories.length === 0) return null;
  return (
    <section aria-labelledby="home-departments-title">
      <h2 id="home-departments-title" className={`${SUBTITLE_CLASS} mb-4`}>
        {t("home.browseByDepartment")}
      </h2>
      <ul className="-mx-[var(--container-padding)] flex snap-x gap-3 overflow-x-auto px-[var(--container-padding)] pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:mx-0 lg:grid lg:grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] lg:px-0">
        {categories.map((category) => (
          <li key={category.id} className="contents">
            <Link
              href={`/shop?category=${encodeURIComponent(entityPublicKey(category))}`}
              className={TILE}
            >
              <CategoryIcon category={category} className="size-6" />
              <span className="line-clamp-2 break-words [hyphens:auto]">
                {pickLocalizedLabel(locale, category.name, category.nameI18n)}
              </span>
            </Link>
          </li>
        ))}
        <li className="contents">
          <Link href="/shop?all=1" className={TILE}>
            <LayoutGrid className="size-6" aria-hidden />
            <span>{t("home.allProducts")}</span>
          </Link>
        </li>
      </ul>
    </section>
  );
}
