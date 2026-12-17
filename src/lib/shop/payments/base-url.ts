import { isProductionLike } from "@/lib/security/runtime";
import { publicSiteOrigin } from "@/lib/security/site-origin";

/** Public https base for back_urls / notification_url. APP_BASE_URL wins; hosted runtimes require https. */
export function paymentsBaseUrl(request: Request): string | null {
  const raw = process.env.APP_BASE_URL?.trim().replace(/\/+$/, "");
  const base = raw || publicSiteOrigin(request);
  if (!base) return null;
  if (isProductionLike() && !base.startsWith("https://")) return null;
  return base;
}
