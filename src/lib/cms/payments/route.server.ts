import "server-only";

import { NextResponse } from "next/server";
import type { CmsAction, CmsUser } from "@/lib/cms/types";
import { cmsGuard } from "@/lib/cms/server/require-cms-auth";
import { noStoreHeaders } from "@/lib/security/http-cache";
import { authRateLimited } from "@/lib/security/auth-rate-limit.server";
import { isSameOrigin } from "@/lib/security/public-request";
import { isServiceRoleConfigured } from "@/lib/supabase/admin";
import { GatewayError } from "./gateways.server";
import { isUuid } from "./validation";

type Ctx = { params: Promise<Record<string, string>> };

export const json = (body: unknown, init?: ResponseInit) =>
  NextResponse.json(body, { ...init, headers: { ...noStoreHeaders, ...(init?.headers ?? {}) } });

/** /api/cms/payments/** plumbing: `payments` permission, same-origin on writes, uuid path params, safe errors. */
export function paymentsRoute(
  action: CmsAction,
  handler: (input: { user: CmsUser; params: Record<string, string>; request: Request }) => Promise<Response>
) {
  return async (request: Request, ctx?: Ctx): Promise<Response> => {
    const auth = await cmsGuard("payments", action);
    if ("response" in auth) return auth.response;
    if (request.method !== "GET" && !isSameOrigin(request)) return json({ error: "Forbidden" }, { status: 403 });
    const params: Record<string, string> = (ctx ? await ctx.params : null) ?? {};
    if (Object.values(params).some((v) => !isUuid(v))) return json({ error: "Not found" }, { status: 404 });
    if (!isServiceRoleConfigured()) return json({ error: "Service unavailable" }, { status: 503 });
    try {
      return await handler({ user: auth.user, params, request });
    } catch (error) {
      if (error instanceof GatewayError) return json({ error: error.message }, { status: error.status });
      console.error(`payments api failed (${request.method} ${new URL(request.url).pathname}):`, error instanceof Error ? error.message : "unknown");
      return json({ error: "Request failed" }, { status: 500 });
    }
  };
}

/** Export downloads: no cross-site navigation / fetch (Sec-Fetch-Site same-origin or none) and 20 exports per user per 10 minutes. */
export async function exportGuard(request: Request, user: CmsUser): Promise<Response | null> {
  const site = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin") ?? request.headers.get("referer");
  let sameOrigin = false;
  try { sameOrigin = !!origin && new URL(origin).origin === new URL(request.url).origin; } catch { /* malformed */ }
  const ok = site ? site === "same-origin" || site === "none" : sameOrigin;
  if (!ok) return json({ error: "Forbidden" }, { status: 403 });
  if (await authRateLimited("orders-export", user.id, 20, 10 * 60_000)) return json({ error: "Too many exports, try again later" }, { status: 429 });
  return null;
}

/** `sensitive=1` adds contact, addresses and unmasked tax ids to exports (route already requires payments edit; audited). */
export const wantsSensitive = (request: Request) => new URL(request.url).searchParams.get("sensitive") === "1";
