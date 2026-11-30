import { NextResponse } from "next/server";
import { decodeCursor, fetchCatalogPage, parseLimit } from "@/lib/cms/server/products/catalog-export.server";
import { checkInMemoryRateLimit } from "@/lib/security/rate-limit";
import { clientIpFromRequest } from "@/lib/security/client-ip";
import { verifyCatalogSignature } from "@/lib/security/signed-request";
import { createServiceClient, isServiceRoleConfigured } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MIN_SECRET_LENGTH = 32;
const HEADERS = { "Cache-Control": "no-store" };

const respond = (body: unknown, status: number, extra: Record<string, string> = {}) =>
  NextResponse.json(body, { status, headers: { ...HEADERS, ...extra } });

function tooMany(retryAfterSeconds: number) {
  return respond({ error: "rate_limited" }, 429, { "Retry-After": String(retryAfterSeconds) });
}

export async function GET(request: Request) {
  const secret = process.env.CRM_CATALOG_SECRET?.trim() ?? "";
  const inbound = process.env.INBOUND_LEADS_SECRET?.trim();
  if (secret.length < MIN_SECRET_LENGTH || secret === inbound) {
    if (secret && secret === inbound) console.warn("CRM_CATALOG_SECRET must differ from INBOUND_LEADS_SECRET");
    return respond({ error: "not_configured" }, 503);
  }

  const url = new URL(request.url);
  const valid = verifyCatalogSignature({
    header: request.headers.get("x-oboya-signature"),
    secret,
    pathname: url.pathname,
    search: url.search,
    nowSeconds: Math.floor(Date.now() / 1000),
  });
  if (!valid) {
    const fail = checkInMemoryRateLimit(`crm-catalog-fail:${clientIpFromRequest(request)}`, {
      max: 60,
      windowMs: 60_000,
    });
    return fail.ok ? respond({ error: "unauthorized" }, 401) : tooMany(fail.retryAfterSeconds);
  }

  const limited = checkInMemoryRateLimit("crm-catalog", { max: 120, windowMs: 60_000 });
  if (!limited.ok) return tooMany(limited.retryAfterSeconds);

  const limit = parseLimit(url.searchParams.getAll("limit"));
  const cursors = url.searchParams.getAll("cursor");
  const cursor = cursors.length === 0 ? null : cursors.length === 1 ? decodeCursor(cursors[0]) : null;
  if (limit === null || (cursors.length > 0 && !cursor)) {
    return respond({ error: "invalid_request" }, 400);
  }

  if (!isServiceRoleConfigured()) return respond({ error: "not_configured" }, 503);
  const page = await fetchCatalogPage(createServiceClient(), { cursor, limit }, url.origin);
  if (!page) return respond({ error: "internal_error" }, 500);
  return respond(page, 200);
}
