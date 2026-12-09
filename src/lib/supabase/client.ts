"use client";

import { createBrowserClient } from "@supabase/ssr";
import { getSupabaseEnv } from "@/lib/supabase/env";

export function createClient() {
  const { url, anonKey } = getSupabaseEnv();
  // Secure on https pages; SameSite=Lax. HttpOnly is impossible here (the browser client reads the session).
  const secure = typeof window !== "undefined" && window.location.protocol === "https:";
  return createBrowserClient(url, anonKey, { cookieOptions: { path: "/", sameSite: "lax", secure } });
}
