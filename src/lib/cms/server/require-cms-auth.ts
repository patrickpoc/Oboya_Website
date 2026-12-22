import "server-only";

import { cache } from "react";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import type { CmsAction, CmsModule, CmsUser } from "@/lib/cms/types";
import { canAccessUser } from "@/lib/cms/permissions/matrix";
import { getCmsUsers } from "@/lib/cms/repositories/users-repository";
import { ensureAccessControlHydrated } from "@/lib/cms/server/access-control.server";
import { rethrowNextSignals } from "@/lib/cms/server/rethrow-next-signals";
import { profileToCmsUser } from "@/lib/cms/server/users.server";
import { createClient } from "@/lib/supabase/server";
import {
  createServiceClient,
  isServiceRoleConfigured,
} from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { isHostedRuntime } from "@/lib/security/runtime";

type ProfileRow = Parameters<typeof profileToCmsUser>[0];

export type CmsAuthOk = { ok: true; user: CmsUser };
export type CmsAuthFail = {
  ok: false;
  status: 401 | 403 | 503;
  error: string;
};
export type CmsAuthResult = CmsAuthOk | CmsAuthFail;

/** Cross-request memo of session+profile within one serverless isolate. */
const SESSION_TTL_MS = 45_000;
const sessionCache = new Map<
  string,
  { expiresAt: number; result: CmsAuthOk }
>();

function getCachedSession(userId: string): CmsAuthOk | null {
  const hit = sessionCache.get(userId);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    sessionCache.delete(userId);
    return null;
  }
  return hit.result;
}

function setCachedSession(userId: string, result: CmsAuthOk) {
  sessionCache.set(userId, {
    expiresAt: Date.now() + SESSION_TTL_MS,
    result,
  });
}

/** Drops the cached session so a role/override/status change applies on the next request. */
export function invalidateCachedSession(userId?: string) {
  if (userId) sessionCache.delete(userId);
  else sessionCache.clear();
}

async function loadActiveProfile(userId: string, email: string): Promise<CmsUser | null> {
  if (isServiceRoleConfigured()) {
    const admin = createServiceClient();
    const { data } = await admin
      .from("cms_user_profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle();
    if (!data) return null;
    return profileToCmsUser(data as ProfileRow, email);
  }

  const supabase = await createClient();
  const { data } = await supabase
    .from("cms_user_profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();
  if (!data) return null;
  return profileToCmsUser(data as ProfileRow, email);
}

/** Deduplicates auth+profile within a single RSC/request tree. */
const resolveCmsSessionUser = cache(async (): Promise<CmsAuthResult> => {
  if (!isSupabaseConfigured()) {
    if (isHostedRuntime()) {
      return {
        ok: false,
        status: 503,
        error: "Service unavailable",
      };
    }
    const fallback = getCmsUsers()[0];
    if (!fallback) {
      return { ok: false, status: 401, error: "Unauthorized" };
    }
    return { ok: true, user: fallback };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    invalidateCachedSession();
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  const cached = getCachedSession(user.id);
  if (cached) {
    return {
      ok: true,
      user: { ...cached.user, email: user.email ?? cached.user.email },
    };
  }

  const profile = await loadActiveProfile(user.id, user.email ?? "");
  if (!profile || profile.status !== "active") {
    invalidateCachedSession(user.id);
    return { ok: false, status: 403, error: "Forbidden" };
  }

  if (
    process.env.CMS_REQUIRE_MFA === "true" &&
    (profile.role === "super_admin" || profile.role === "admin")
  ) {
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.currentLevel !== "aal2") {
      invalidateCachedSession(user.id);
      return {
        ok: false,
        status: 403,
        error: "Multi-factor authentication required",
      };
    }
  }

  const ok: CmsAuthOk = {
    ok: true,
    user: { ...profile, email: user.email ?? profile.email },
  };
  setCachedSession(user.id, ok);
  return ok;
});

/**
 * Cold start with an unreadable access matrix: fail closed (503) instead of guessing
 * permissions. A Super Admin has full access by code, independent of the matrix, so
 * they are let through and can still repair the document.
 */
async function accessUnavailable(): Promise<CmsAuthFail | null> {
  try {
    await ensureAccessControlHydrated();
    return null;
  } catch (error) {
    rethrowNextSignals(error);
    console.error("Access control unavailable:", error);
    try {
      const session = await resolveCmsSessionUser();
      if (session.ok && session.user.role === "super_admin") return null;
    } catch (sessionError) {
      rethrowNextSignals(sessionError);
    }
    return { ok: false, status: 503, error: "Service unavailable" };
  }
}

export async function requireCmsAuth(input: {
  module: CmsModule;
  action?: CmsAction;
}): Promise<CmsAuthResult> {
  const action = input.action ?? "view";
  const unavailable = await accessUnavailable();
  if (unavailable) return unavailable;
  const session = await resolveCmsSessionUser();
  if (!session.ok) return session;

  if (!canAccessUser(session.user, input.module, action)) {
    return { ok: false, status: 403, error: "Forbidden" };
  }

  return session;
}

/** Active CMS session only (no module check) — used to hydrate access matrix. */
export async function requireCmsSession(): Promise<CmsAuthResult> {
  const unavailable = await accessUnavailable();
  if (unavailable) return unavailable;
  return resolveCmsSessionUser();
}

/**
 * CSRF defence for cookie-authenticated writes: browsers always send Origin on
 * non-GET requests, so a present Origin that is not our host is rejected. A missing
 * Origin (server-to-server, tests) carries no ambient browser credentials and passes.
 */
async function crossOriginResponse(): Promise<NextResponse | null> {
  let origin: string | null;
  let host: string | null;
  try {
    const store = await headers();
    origin = store.get("origin");
    host = store.get("x-forwarded-host") ?? store.get("host");
  } catch {
    return null; // outside a request scope
  }
  if (!origin || !host) return null;
  try {
    if (new URL(origin).host === host) return null;
  } catch {
    /* fall through */
  }
  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

export async function cmsGuardSession(): Promise<
  { user: CmsUser } | { response: NextResponse }
> {
  const crossOrigin = await crossOriginResponse();
  if (crossOrigin) return { response: crossOrigin };
  const result = await requireCmsSession();
  if (!result.ok) {
    return {
      response: NextResponse.json(
        { error: result.error },
        { status: result.status }
      ),
    };
  }
  return { user: result.user };
}

/** Super Admin only — Access Control APIs/UI. */
export async function requireSuperAdmin(): Promise<CmsAuthResult> {
  const unavailable = await accessUnavailable();
  if (unavailable) return unavailable;
  const session = await resolveCmsSessionUser();
  if (!session.ok) return session;
  if (session.user.role !== "super_admin") {
    return { ok: false, status: 403, error: "Forbidden" };
  }
  return session;
}

export async function cmsGuardSuperAdmin(): Promise<
  { user: CmsUser } | { response: NextResponse }
> {
  const crossOrigin = await crossOriginResponse();
  if (crossOrigin) return { response: crossOrigin };
  const result = await requireSuperAdmin();
  if (!result.ok) {
    return {
      response: NextResponse.json(
        { error: result.error },
        { status: result.status }
      ),
    };
  }
  return { user: result.user };
}

export async function cmsGuard(
  module: CmsModule,
  action: CmsAction = "view"
): Promise<{ user: CmsUser } | { response: NextResponse }> {
  const crossOrigin = await crossOriginResponse();
  if (crossOrigin) return { response: crossOrigin };
  const result = await requireCmsAuth({ module, action });
  if (!result.ok) {
    return {
      response: NextResponse.json(
        { error: result.error },
        { status: result.status }
      ),
    };
  }
  return { user: result.user };
}

/** Succeeds if any of the module/action pairs is allowed. */
export async function cmsGuardAny(
  checks: Array<{ module: CmsModule; action: CmsAction }>
): Promise<{ user: CmsUser } | { response: NextResponse }> {
  const crossOrigin = await crossOriginResponse();
  if (crossOrigin) return { response: crossOrigin };
  let lastFail: CmsAuthFail | null = null;
  for (const check of checks) {
    const result = await requireCmsAuth(check);
    if (result.ok) return { user: result.user };
    lastFail = result;
    if (result.status === 401 || result.status === 503) {
      return {
        response: NextResponse.json(
          { error: result.error },
          { status: result.status }
        ),
      };
    }
  }
  return {
    response: NextResponse.json(
      { error: lastFail?.error ?? "Forbidden" },
      { status: lastFail?.status ?? 403 }
    ),
  };
}
