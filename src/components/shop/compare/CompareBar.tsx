"use client";

import Image from "next/image";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { useShop } from "@/contexts/ShopContext";
import { COMPARE_MAX, useCompare } from "@/lib/shop/compare";
import { resolveVariantImage } from "@/lib/shop/color-variants";
import { needsUnoptimized } from "@/lib/shop/image-host";
import { useCookieConsentVisible } from "@/lib/shop/use-bottom-overlays";
import { useProductName } from "@/lib/shop/use-product-name";
import type { ShopProduct } from "@/lib/shop/types";

/** Floating bar that links to the compare page while products are selected. */
export function CompareBar() {
  const t = useTranslations("shop");
  const pathname = usePathname();
  const getProductName = useProductName();
  const { catalogReady, getProductById } = useShop();
  const { ids, clear } = useCompare();
  const consentVisible = useCookieConsentVisible();

  if (!catalogReady || pathname.endsWith("/shop/compare")) return null;
  const products = ids
    .map((id) => getProductById(id))
    .filter((product): product is ShopProduct => Boolean(product));
  if (products.length === 0) return null;
  // Below lg the cookie consent banner owns the bottom edge.
  const hideBelowLg = consentVisible ? "max-lg:hidden" : "";

  return (
    <section
      aria-label={t("compare.barLabel")}
      // Mobile: left of the quote FAB (right-4, 56px). Desktop: centered, clear of the quote chip.
      style={{ bottom: "calc(var(--shop-action-bar, 0px) + 1rem)" }}
      className={`fixed left-4 z-40 flex max-w-[calc(100vw-6.5rem)] items-center gap-2 rounded-full border border-border bg-white py-1.5 pr-1.5 pl-2 shadow-[0_8px_32px_rgb(1_32_63/22%)] lg:left-1/2 lg:max-w-none lg:-translate-x-1/2 ${hideBelowLg}`}
    >
      <ul className="flex shrink-0 -space-x-2">
        {products.map((product) => {
          const image = resolveVariantImage(product, null);
          return (
            <li
              key={product.id}
              className="relative size-9 overflow-hidden rounded-full border-2 border-white bg-oboya-soft-white"
            >
              <Image
                src={image}
                alt={getProductName(product)}
                fill
                sizes="36px"
                unoptimized={needsUnoptimized(image)}
                className="object-contain p-0.5"
              />
            </li>
          );
        })}
      </ul>
      <span className="hidden text-sm font-medium whitespace-nowrap text-oboya-blue-dark sm:inline">
        {t("compare.barTitle", { count: products.length, max: COMPARE_MAX })}
      </span>
      <span className="sr-only sm:hidden">
        {t("compare.barTitle", { count: products.length, max: COMPARE_MAX })}
      </span>
      <Link
        href="/shop/compare"
        className="inline-flex h-11 shrink-0 items-center rounded-full bg-oboya-green px-4 text-sm font-semibold whitespace-nowrap text-oboya-blue-dark hover:bg-oboya-green/90 focus-visible:ring-2 focus-visible:ring-oboya-blue/40 focus-visible:outline-none"
      >
        {t("compare.compareNow")}
      </Link>
      <button
        type="button"
        onClick={clear}
        aria-label={t("compare.clearAll")}
        className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-oboya-soft-white hover:text-oboya-blue-dark focus-visible:ring-2 focus-visible:ring-oboya-blue/40 focus-visible:outline-none"
      >
        <X className="size-4" aria-hidden />
      </button>
    </section>
  );
}
