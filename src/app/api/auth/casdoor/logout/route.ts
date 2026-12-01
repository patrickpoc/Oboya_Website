import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getCasdoorConfig, isCasdoorConfigured } from "@/lib/auth/casdoor/config";
import { createOAuthState } from "@/lib/auth/casdoor/pkce";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

/**
 * Admin sign-out. Always drops the Supabase session. When the session came
 * from Casdoor (an id_token is on file), the browser continues to Casdoor's
 * OIDC end-session endpoint so the single sign-on session ends as well;
 * Casdoor only redirects back to URLs registered on the application.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = url.origin;
  const secure = url.protocol === "https:";

  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }

  const cookieStore = await cookies();
  const idToken = cookieStore.get("casdoor_id_token")?.value;

  let target = `${origin}/admin/login`;
  if (idToken && isCasdoorConfigured()) {
    const config = getCasdoorConfig(origin);
    const logoutUrl = new URL(config.logoutUrl);
    logoutUrl.searchParams.set("id_token_hint", idToken);
    logoutUrl.searchParams.set("post_logout_redirect_uri", config.postLogoutUri);
    logoutUrl.searchParams.set("state", createOAuthState());
    target = logoutUrl.toString();
  }

  const response = NextResponse.redirect(target);
  response.cookies.set("casdoor_id_token", "", {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: 0,
  });
  // The post-logout URI must be query-free for Casdoor's Redirect URL check.
  // A short-lived first-party cookie lets the login page show a notice.
  response.cookies.set("casdoor_signed_out", "1", {
    httpOnly: false,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: 5 * 60,
  });
  return response;
}
