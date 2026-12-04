import { sanitizeRichHtml } from "@/lib/cms/sanitize-rich-html.core";

const TAG = /<\/?[a-z][^>]*>/gi;
const UNSAFE = /\bon[a-z]+\s*=|javascript:/i;

/**
 * True when the sanitizer would drop markup from `html` (disallowed tags, event
 * handlers, javascript: links). Formatting-only differences are not reported.
 */
export function htmlWouldBeStripped(html: string): boolean {
  const input = (html ?? "").trim();
  if (!input || !input.includes("<")) return false;
  const before = input.match(TAG)?.length ?? 0;
  const clean = sanitizeRichHtml(input);
  const after = clean.match(TAG)?.length ?? 0;
  return after < before || (UNSAFE.test(input) && !UNSAFE.test(clean));
}
