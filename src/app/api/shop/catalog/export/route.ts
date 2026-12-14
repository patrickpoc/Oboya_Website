import { z } from "zod";
import { locales } from "@/i18n/routing";
import { clientIpFromRequest } from "@/lib/security/client-ip";
import { authRateLimited } from "@/lib/security/auth-rate-limit.server";
import { catalogFilename, toCsv, toXlsx } from "@/lib/shop/catalog-export";
import { isCatalogDownloadEnabled, loadCatalogExport, resolveCatalogExportRequest } from "@/lib/shop/catalog-export.server";

/** Public catalog download (CSV / Excel). 404 unless enabled in the shop config; never contains prices. */
const querySchema = z.object({
  format: z.enum(["csv", "xlsx"]),
  locale: z.enum(locales).default("en"),
  category: z.string().trim().max(80).default(""),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/)
    .or(z.literal(""))
    .default(""),
});

const notFound = () => new Response("Not found", { status: 404 });

export async function GET(request: Request) {
  const parsed = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return notFound();
  const { format, locale, category, country } = parsed.data;

  if (!(await isCatalogDownloadEnabled(format))) return notFound();
  if (await authRateLimited("catalog-export", clientIpFromRequest(request), 20, 10 * 60 * 1000)) {
    return new Response("Too many requests", { status: 429, headers: { "Retry-After": "600" } });
  }

  const resolved = await resolveCatalogExportRequest(category, country);
  if (!resolved.ok) return resolved.error === "country" ? new Response("Invalid country", { status: 400 }) : notFound();
  const data = await loadCatalogExport(locale, resolved.categoryId, resolved.country);
  if (!data.found) return notFound();

  const headers = {
    "Content-Disposition": `attachment; filename="${catalogFilename(format, data.categoryKey)}"`,
    // CDN absorbs repeat downloads; CMS writes also invalidate the underlying cached rows via the catalog tag.
    "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
    "X-Content-Type-Options": "nosniff",
  };
  if (format === "csv") {
    return new Response(toCsv(data.rows, data.labels), {
      headers: { ...headers, "Content-Type": "text/csv; charset=utf-8" },
    });
  }
  return new Response(Buffer.from(toXlsx(data.rows, data.labels)), {
    headers: {
      ...headers,
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    },
  });
}
