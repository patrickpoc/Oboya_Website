import { isHostedRuntime } from "@/lib/security/runtime";

function configuredSiteUrl(): URL | null {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) return null;
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

/**
 * Public origin for links we hand to third parties (e.g. Supabase reset `redirectTo`). Always the configured
 * NEXT_PUBLIC_SITE_URL; the request origin (Host header) is used only off-hosting (local/dev/CI). Null when a hosted
 * runtime has no valid site URL.
 */
export function publicSiteOrigin(request: Request): string | null {
  const site = configuredSiteUrl();
  if (site) return site.origin;
  return isHostedRuntime() ? null : new URL(request.url).origin;
}

/** Hostnames our pages are served from: site host + its www/apex twin, Vercel deployment hosts, localhost off-host. */
export function allowedSiteHostnames(): Set<string> {
  const hosts = new Set<string>();
  const site = configuredSiteUrl();
  if (site) {
    const h = site.hostname.toLowerCase();
    hosts.add(h);
    hosts.add(h.startsWith("www.") ? h.slice(4) : `www.${h}`);
  }
  for (const v of [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL]) {
    const h = v?.trim().toLowerCase().replace(/^https?:\/\//, "").split("/")[0];
    if (h) hosts.add(h);
  }
  if (!isHostedRuntime()) {
    hosts.add("localhost");
    hosts.add("127.0.0.1");
  }
  return hosts;
}
