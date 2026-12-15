"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Download } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useShop } from "@/contexts/ShopContext";
import { usePathname } from "@/i18n/navigation";
import { CATALOG_DOWNLOAD_FORMATS } from "@/lib/cms/shop-config/types";
import { parseCategoryRoutePath } from "@/lib/shop/category-routes";

/** "Download catalog" menu; renders nothing unless the admin enabled downloads (master switch + format). */
export function CatalogDownloadMenu() {
  const t = useTranslations("shop.catalogExport");
  const locale = useLocale();
  const { shopConfig, countryCode } = useShop();
  const category = parseCategoryRoutePath(usePathname())?.category ?? "";
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event.type === "keydown" && (event as KeyboardEvent).key !== "Escape") return;
      if (event.type === "pointerdown" && rootRef.current?.contains(event.target as Node)) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const cfg = shopConfig.catalogDownload;
  const formats = cfg.enabled ? CATALOG_DOWNLOAD_FORMATS.filter((format) => cfg[format]) : [];
  if (formats.length === 0) return null;

  const params = new URLSearchParams();
  if (category) params.set("category", category);
  if (countryCode) params.set("country", countryCode);
  const hrefFor = (format: (typeof formats)[number]) => {
    if (format === "pdf") return `/${locale}/shop/catalog/print${params.size ? `?${params}` : ""}`;
    const qs = new URLSearchParams(params);
    qs.set("format", format);
    qs.set("locale", locale);
    return `/api/shop/catalog/export?${qs}`;
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-oboya-blue hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oboya-green"
      >
        <Download className="size-4" aria-hidden />
        {t("button")}
        <ChevronDown className="size-4" aria-hidden />
      </button>
      {open ? (
        <ul className="absolute left-0 z-30 mt-1 min-w-48 overflow-hidden rounded-lg border border-border bg-white py-1 shadow-lg">
          {formats.map((format) => (
            <li key={format}>
              <a
                href={hrefFor(format)}
                {...(format === "pdf" ? { target: "_blank", rel: "noopener" } : { download: "" })}
                onClick={() => setOpen(false)}
                className="flex min-h-11 items-center px-3 text-sm text-oboya-blue-dark hover:bg-oboya-soft-white"
              >
                {t(`format_${format}`)}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
