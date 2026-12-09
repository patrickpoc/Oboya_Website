import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { supabaseCookieOptions } from "@/lib/supabase/cookie-options";
import { safeAdminNext } from "@/lib/security/admin-next";
import { defaultLocale, locales } from "@/i18n/routing";

export function isCustomerUser(user: { app_metadata?: Record<string, unknown> }) {
  return user.app_metadata?.account_type === "customer";
}

function mustChangePassword(user: {
  user_metadata?: Record<string, unknown>;
  app_metadata?: Record<string, unknown>;
}) {
  return (
    user.user_metadata?.must_change_password === true ||
    user.app_metadata?.must_change_password === true
  );
}

export async function updateSession(
  request: NextRequest,
  requestHeaders?: Headers
) {
  const nextInit = requestHeaders
    ? { request: { headers: requestHeaders } }
    : { request };
  let supabaseResponse = NextResponse.next(nextInit);
  const { url, anonKey } = getSupabaseEnv();

  const supabase = createServerClient(url, anonKey, {
    cookieOptions: supabaseCookieOptions(),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        supabaseResponse = NextResponse.next(nextInit);
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  const isLoginPage =
    pathname === "/admin/login" ||
    pathname === "/admin/forgot-password" ||
    pathname === "/admin/reset-password";
  const isChangePasswordPage = pathname === "/admin/change-password";
  const isAuthCallback = pathname.startsWith("/auth/callback");

  if (!user && !isLoginPage && !isAuthCallback) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/admin/login";
    redirectUrl.searchParams.set("next", safeAdminNext(pathname));
    return NextResponse.redirect(redirectUrl);
  }

  if (user && isCustomerUser(user) && !isLoginPage && !isAuthCallback) {
    // Shop customers never see the admin: send them to their account (login pages stay reachable
    // so a customer can sign in with a staff identity without clearing cookies first).
    const raw = request.cookies.get("NEXT_LOCALE")?.value;
    const locale = (locales as readonly string[]).includes(raw ?? "") ? raw : defaultLocale;
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = `/${locale}/account`;
    redirectUrl.search = "";
    return NextResponse.redirect(redirectUrl);
  }

  if (user && !(isCustomerUser(user) && isLoginPage)) {
    const needsPasswordChange = mustChangePassword(user);

    if (needsPasswordChange && !isChangePasswordPage && !isAuthCallback) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = "/admin/change-password";
      redirectUrl.search = "";
      return NextResponse.redirect(redirectUrl);
    }

    if (!needsPasswordChange && isChangePasswordPage) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = "/admin/dashboard";
      redirectUrl.search = "";
      return NextResponse.redirect(redirectUrl);
    }

    if (isLoginPage) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = needsPasswordChange
        ? "/admin/change-password"
        : "/admin/dashboard";
      redirectUrl.search = "";
      return NextResponse.redirect(redirectUrl);
    }
  }

  return supabaseResponse;
}
