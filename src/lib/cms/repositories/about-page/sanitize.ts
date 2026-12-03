import { sanitizeSiteImageUrl } from "@/lib/cms/media-url";
import { defaultSettings } from "@/lib/cms/repositories/about-page/defaults";
import type { AboutPageSettings } from "@/lib/cms/repositories/about-page/types";

const IMAGE_KEYS = new Set(["src", "image"]);
const LINK_KEYS = new Set(["ctaHref", "href", "cultureCtaHref"]);

/** Internal path ("/x") or https URL; anything else becomes "". */
export function sanitizeAboutLink(value: string): string {
  const v = value.trim();
  if (!v) return "";
  if (/[\s\\]/.test(v)) return "";
  if (v.startsWith("/")) return v.startsWith("//") ? "" : v;
  try {
    const url = new URL(v);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : "";
  } catch {
    return "";
  }
}

function collectImages(node: unknown, out: Set<string>, key = "") {
  if (typeof node === "string") {
    if (IMAGE_KEYS.has(key) && node) out.add(node);
  } else if (Array.isArray(node)) {
    node.forEach((n) => collectImages(n, out, key));
  } else if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) collectImages(v, out, k);
  }
}

/** Plain text only: tags and control characters are removed from every string. */
export function stripAboutMarkup(value: string): string {
  return value.replace(/<[^>]*>/g, "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
}

/** Paths of links/images that sanitizing would blank (used to reject a save with 400). */
export function findAboutInvalidFields(settings: AboutPageSettings): string[] {
  const known = new Set<string>();
  collectImages(defaultSettings(), known);
  const bad: string[] = [];
  const walk = (node: unknown, key: string, at: string) => {
    if (typeof node === "string") {
      const v = node.trim();
      if (!v) return;
      if (IMAGE_KEYS.has(key) && !known.has(v) && !sanitizeSiteImageUrl(v)) bad.push(at);
      else if (LINK_KEYS.has(key) && !sanitizeAboutLink(v)) bad.push(at);
    } else if (Array.isArray(node)) {
      node.forEach((n, i) => walk(n, key, `${at}.${i}`));
    } else if (node && typeof node === "object") {
      for (const [k, v] of Object.entries(node)) walk(v, k, at ? `${at}.${k}` : k);
    }
  };
  walk(settings, "", "");
  return bad;
}

/**
 * Write-side cleanup: plain text, validated links and images. Images that are
 * part of the built-in defaults (e.g. stock photos) are kept as they are.
 */
export function sanitizeAboutPageSettings(settings: AboutPageSettings): AboutPageSettings {
  const known = new Set<string>();
  collectImages(defaultSettings(), known);

  const walk = (node: unknown, key = ""): unknown => {
    if (typeof node === "string") {
      if (IMAGE_KEYS.has(key)) {
        const v = node.trim();
        return known.has(v) ? v : sanitizeSiteImageUrl(v);
      }
      if (LINK_KEYS.has(key)) return sanitizeAboutLink(node);
      return stripAboutMarkup(node);
    }
    if (Array.isArray(node)) return node.map((n) => walk(n, key));
    if (node && typeof node === "object") {
      return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, walk(v, k)]));
    }
    return node;
  };

  return walk(settings) as AboutPageSettings;
}
