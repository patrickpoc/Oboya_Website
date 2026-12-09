import { createServerClient } from "@supabase/ssr";
import type { NextRequest, NextResponse } from "next/server";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { supabaseCookieOptions } from "@/lib/supabase/cookie-options";
import { locales } from "@/i18n/routing";

const CUSTOMER_PATH = new RegExp(`^/(${locales.join("|")})/(account|checkout)(/|$)`);
export const isCustomerPath = (pathname: string) => CUSTOMER_PATH.test(pathname);

/**
 * Refreshes the Supabase auth cookies for customer pages onto `response` (the intl response).
 * Never redirects: gating is done by RSC/DAL and the checkout gate. Skipped for anonymous
 * visitors (no sb-* cookie) so shop browsing costs no extra auth call.
 */
export async function refreshCustomerSession(request: NextRequest, response: NextResponse): Promise<NextResponse> {
  if (!request.cookies.getAll().some((c) => c.name.startsWith("sb-"))) return response;
  const { url, anonKey } = getSupabaseEnv();
  const supabase = createServerClient(url, anonKey, {
    cookieOptions: supabaseCookieOptions(),
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          request.cookies.set(name, value);
          response.cookies.set(name, value, options);
        });
      },
    },
  });
  await supabase.auth.getUser();
  return response;
}
