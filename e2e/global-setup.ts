import * as nextEnv from "@next/env";

/** Belt and braces: the e2e run must never see real Supabase credentials. */
export default function globalSetup() {
  // Same empty overrides as webServer.env; they win over .env.local.
  process.env.NEXT_PUBLIC_SUPABASE_URL = "";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "";
  (nextEnv.loadEnvConfig ?? (nextEnv as unknown as { default: typeof nextEnv }).default.loadEnvConfig)(process.cwd(), false, console, true);
  if (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("e2e refused: Supabase credentials are loaded (values not shown)");
  }
}
