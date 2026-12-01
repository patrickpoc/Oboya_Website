import { NextResponse } from "next/server";
import { normalizeExternalUrl } from "@/lib/cms/news-external";
import { buildLinkPreview } from "@/lib/cms/server/link-preview.server";
import { cmsGuard } from "@/lib/cms/server/require-cms-auth";
import { RemoteFetchError } from "@/lib/security/safe-remote-fetch";
import { checkInMemoryRateLimit } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";
// DNS, up to 3 redirects and the page read share a 10 s budget; leave room for the image import.
export const maxDuration = 60;

const LIMIT = { max: 20, windowMs: 10 * 60 * 1000 };

/** Reads title, summary, image, date, outlet and language from a press-coverage URL. */
export async function POST(request: Request) {
  const auth = await cmsGuard("blog", "edit");
  if ("response" in auth) return auth.response;

  const limited = checkInMemoryRateLimit(`link-preview:${auth.user.id}`, LIMIT);
  if (!limited.ok) {
    return NextResponse.json(
      { error: "Too many link lookups. Try again in a few minutes." },
      { status: 429, headers: { "Retry-After": String(limited.retryAfterSeconds) } }
    );
  }

  let url: string | null = null;
  try {
    const body = (await request.json()) as { url?: unknown };
    url = normalizeExternalUrl(body.url);
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  if (!url) return NextResponse.json({ error: "A valid https URL is required." }, { status: 400 });

  // Importing the og:image writes to the media library, so it needs media:create as well.
  const media = await cmsGuard("media", "create");
  try {
    return NextResponse.json(await buildLinkPreview(url, { canImportImage: !("response" in media) }));
  } catch (error) {
    if (error instanceof RemoteFetchError) {
      return NextResponse.json({ error: "That page could not be read." }, { status: 422 });
    }
    console.error("Link preview failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Could not read the link." }, { status: 500 });
  }
}
