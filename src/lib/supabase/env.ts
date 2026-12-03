/** Fail-closed switch set by the Playwright web server: never talk to Supabase. */
export function isE2EOffline() {
  return process.env.OBOYA_E2E_OFFLINE === "1";
}

export function isSupabaseConfigured() {
  if (isE2EOffline()) return false;
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

export function getSupabaseEnv() {
  if (isE2EOffline()) {
    throw new Error("Supabase is disabled (OBOYA_E2E_OFFLINE=1)");
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY"
    );
  }

  return { url, anonKey };
}
