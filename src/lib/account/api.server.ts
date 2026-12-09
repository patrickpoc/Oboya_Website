import "server-only";

import { NextResponse } from "next/server";
import { noStoreHeaders } from "@/lib/security/http-cache";
import { clientIpFromRequest } from "@/lib/security/client-ip";
import { isSameOrigin, readBoundedJson } from "@/lib/security/public-request";

export const accountJson = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: noStoreHeaders });
export const accountFail = (error: string, status: number, extra: Record<string, unknown> = {}) =>
  accountJson({ error, ...extra }, status);

/**
 * Best-effort per-instance fixed-window limiter (no shared store yet). The real OTP brake is Supabase Auth's own
 * limits + Turnstile; this only blunts abuse of our own routes.
 */
const hits = new Map<string, { n: number; reset: number }>();
export function accountRateLimited(bucket: string, key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  if (hits.size > 5000) for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
  const id = `${bucket}:${key}`;
  const cur = hits.get(id);
  if (!cur || cur.reset <= now) {
    hits.set(id, { n: 1, reset: now + windowMs });
    return false;
  }
  cur.n += 1;
  return cur.n > max;
}
export const resetAccountRateLimits = () => hits.clear();

/** Origin check + bounded JSON. Returns a response on failure. */
export async function readAccountBody(
  request: Request,
  maxBytes = 4096
): Promise<{ res: Response; body?: undefined } | { res?: undefined; body: unknown }> {
  if (!isSameOrigin(request)) return { res: accountFail("forbidden", 403) };
  const read = await readBoundedJson(request, maxBytes);
  if (!read.ok) return { res: accountFail(read.status === 413 ? "payloadTooLarge" : "invalidBody", read.status) };
  return { body: read.body };
}

export const accountClientKey = (request: Request) => clientIpFromRequest(request);
