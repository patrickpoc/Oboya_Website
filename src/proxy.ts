import createIntlMiddleware from "next-intl/middleware";
import { NextRequest, NextResponse } from "next/server";
import { routing } from "./i18n/routing";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { updateSession } from "@/lib/supabase/middleware";
import { isCustomerPath, refreshCustomerSession } from "@/lib/supabase/customer-session";
import { isHostedRuntime } from "@/lib/security/runtime";
import { legacyCategoryRedirect, pageParamRedirect } from "@/lib/shop/listing-redirects";

const intlMiddleware = createIntlMiddleware(routing);

function withSecureLocaleCookie(request: NextRequest, response: NextResponse) {
  const locale = response.cookies.get("NEXT_LOCALE")?.value;
  if (!locale) return response;
  response.cookies.set("NEXT_LOCALE", locale, {
    path: "/",
    sameSite: "lax",
    secure: request.nextUrl.protocol === "https:",
  });
  return response;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hosted = isHostedRuntime();
  const requestHeaders = new Headers(request.headers);
  // Never trust an inbound value: the admin layout reads this header for its own routing decisions.
  requestHeaders.delete("x-admin-pathname");
  if (pathname.startsWith("/admin")) {
    requestHeaders.set("x-admin-pathname", pathname);
  }
  // Same pattern for the customer portal: lets its layout keep the deep link when redirecting to login.
  requestHeaders.delete("x-account-pathname");
  if (/^\/[^/]+\/account(\/|$)/.test(pathname)) {
    requestHeaders.set("x-account-pathname", pathname + request.nextUrl.search);
  }

  if (hosted && !isSupabaseConfigured() && pathname.startsWith("/admin")) {
    return new NextResponse("Service unavailable", { status: 503 });
  }

  // Customer auth return: the route handler exchanges the code itself; no admin gating here.
  if (pathname.startsWith("/auth/account")) {
    return NextResponse.next({ request: { headers: requestHeaders } });
  }

  if (
    isSupabaseConfigured() &&
    (pathname.startsWith("/admin") || pathname.startsWith("/auth"))
  ) {
    return updateSession(request, requestHeaders);
  }

  if (pathname.startsWith("/admin")) {
    return NextResponse.next({ request: { headers: requestHeaders } });
  }

  // Malformed %-escapes in a shop path would otherwise 500 inside the router.
  if (pathname.includes("/shop/")) {
    try {
      decodeURIComponent(pathname);
    } catch {
      return new NextResponse("Not found", { status: 404 });
    }
  }

  const legacy = legacyCategoryRedirect(request) ?? pageParamRedirect(request);
  if (legacy) return legacy;

  const intlRequest = requestHeaders.has("x-account-pathname") || request.headers.has("x-account-pathname") ? new NextRequest(request, { headers: requestHeaders }) : request;
  const response = withSecureLocaleCookie(request, intlMiddleware(intlRequest));
  if (isSupabaseConfigured() && isCustomerPath(pathname)) {
    return refreshCustomerSession(request, response);
  }
  return response;
}

/**
 * `/api` is excluded: route handlers enforce auth themselves (requireCmsAuth
 * also returns 503 when Supabase is unconfigured), so running the proxy there
 * only added an invocation per API call.
 */
export const config = {
  // `/admin` and `/auth` are listed explicitly so a dotted path (`/admin/x.y`) can never skip the proxy.
  matcher: ["/admin/:path*", "/auth/:path*", "/((?!api|_next|_vercel|.*\\..*).*)"],
};
