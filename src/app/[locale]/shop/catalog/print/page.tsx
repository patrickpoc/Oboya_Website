import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { z } from "zod";
import { siteConfig } from "@/constants/site";
import { clientIpFromRequest } from "@/lib/security/client-ip";
import { authRateLimited } from "@/lib/security/auth-rate-limit.server";
import { CATALOG_EXPORT_COLUMNS } from "@/lib/shop/catalog-export";
import { isCatalogDownloadEnabled, loadCatalogExport, resolveCatalogExportRequest } from "@/lib/shop/catalog-export.server";
import { PrintButton } from "./PrintButton";

/**
 * "PDF" catalog: a branded, print-optimised table the browser saves as PDF (Print > Save as PDF).
 * No PDF library: server-side PDF engines need embedded fonts for pt/es/zh text and add a dependency.
 */
export const metadata: Metadata = { robots: { index: false, follow: false } };

const paramsSchema = z.object({
  category: z.string().trim().max(80).catch(""),
  country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/).catch(""),
});

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function CatalogPrintPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!(await isCatalogDownloadEnabled("pdf"))) notFound();
  const raw = await searchParams;
  const { category, country } = paramsSchema.parse({
    category: Array.isArray(raw.category) ? raw.category[0] : raw.category,
    country: Array.isArray(raw.country) ? raw.country[0] : raw.country,
  });
  const resolved = await resolveCatalogExportRequest(category, country);
  if (!resolved.ok) notFound();
  const ip = clientIpFromRequest(new Request("http://localhost", { headers: await headers() }));
  if (await authRateLimited("catalog-print", ip, 30, 10 * 60 * 1000)) notFound();
  const data = await loadCatalogExport(locale, resolved.categoryId, resolved.country);
  if (!data.found) notFound();
  const t = await getTranslations({ locale, namespace: "shop.catalogExport" });
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date());

  return (
    <main className="mx-auto max-w-[1200px] bg-white p-6 text-oboya-blue-dark print:max-w-none print:p-0">
      <header className="mb-4 flex flex-wrap items-end justify-between gap-3 border-b-4 border-oboya-blue pb-3">
        <div>
          <p className="text-xs font-semibold tracking-[0.18em] text-oboya-orange uppercase">{siteConfig.name}</p>
          <h1 className="text-2xl font-semibold">
            {data.title}
            {data.categoryName ? ` - ${data.categoryName}` : ""}
          </h1>
          <p className="text-xs text-muted-foreground">
            {t("generated", { date })} · {t("count", { count: data.rows.length })}
          </p>
        </div>
        <PrintButton label={t("print")} />
      </header>
      <table className="w-full border-collapse text-[11px] leading-snug print:text-[9px]">
        <thead className="table-header-group">
          <tr className="bg-oboya-blue text-left text-white print:[print-color-adjust:exact]">
            {CATALOG_EXPORT_COLUMNS.map((c) => (
              <th key={c} className="px-1.5 py-1 font-semibold">
                {data.labels.columns[c]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((row, i) => (
            <tr key={`${row.sku}-${i}`} className="break-inside-avoid border-b border-border align-top even:bg-oboya-soft-white print:[print-color-adjust:exact]">
              {CATALOG_EXPORT_COLUMNS.map((c) => (
                <td key={c} className="px-1.5 py-1 break-words">
                  {row[c]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
