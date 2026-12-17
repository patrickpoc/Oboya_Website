import "server-only";

import { NextResponse } from "next/server";
import type { CmsAction, CmsUser } from "@/lib/cms/types";
import { cmsGuard } from "@/lib/cms/server/require-cms-auth";
import { CustomerServiceError } from "@/lib/cms/server/customers.server";
import { isUuid } from "@/lib/cms/customers/validation";
import { noStoreHeaders } from "@/lib/security/http-cache";
import { isServiceRoleConfigured } from "@/lib/supabase/admin";

type Ctx = { params: Promise<Record<string, string>> };

/**
 * Common plumbing for /api/cms/customers/**: `cmsGuard("customers", action)`, uuid validation of every
 * path segment, service-role availability, and error mapping. Logs never include request bodies or PII.
 */
export function customerRoute(
  action: CmsAction,
  handler: (input: { user: CmsUser; params: Record<string, string>; request: Request }) => Promise<Response>
) {
  return async (request: Request, ctx?: Ctx): Promise<Response> => {
    const auth = await cmsGuard("customers", action);
    if ("response" in auth) return auth.response;
    const params: Record<string, string> = (ctx ? await ctx.params : null) ?? {};
    for (const value of Object.values(params)) {
      if (!isUuid(value)) return NextResponse.json({ error: "Not found" }, { status: 404, headers: noStoreHeaders });
    }
    if (!isServiceRoleConfigured()) {
      return NextResponse.json({ error: "Service unavailable" }, { status: 503, headers: noStoreHeaders });
    }
    try {
      return await handler({ user: auth.user, params, request });
    } catch (error) {
      if (error instanceof CustomerServiceError) {
        return NextResponse.json({ error: error.message }, { status: error.status, headers: noStoreHeaders });
      }
      console.error(`customers api failed (${request.method} ${new URL(request.url).pathname}):`, error instanceof Error ? error.message : "unknown");
      return NextResponse.json({ error: "Request failed" }, { status: 500, headers: noStoreHeaders });
    }
  };
}

export const json = (body: unknown, init?: ResponseInit) =>
  NextResponse.json(body, { ...init, headers: { ...noStoreHeaders, ...(init?.headers ?? {}) } });

export const badRequest = (error: string) => json({ error }, { status: 400 });

export async function readJson(request: Request): Promise<unknown> {
  return request.json().catch(() => null);
}
