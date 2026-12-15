import createIntlMiddleware from "next-intl/middleware";
import { type NextRequest, NextResponse } from "next/server";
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
  if (pathname.startsWith("/admin")) {
    requestHeaders.set("x-admin-pathname", pathname);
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

  const response = withSecureLocaleCookie(request, intlMiddleware(request));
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
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
