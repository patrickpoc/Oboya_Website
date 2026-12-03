/**
 * Tolerant, dependency-free extractor of page metadata (title, summary, image, date, outlet,
 * language) from the HTML head. Pure: input is text, output is plain text and URLs.
 */

export const LINK_TITLE_MAX = 300;
export const LINK_DESCRIPTION_MAX = 1000;
export const LINK_SITE_MAX = 120;
const JSON_LD_MAX = 100_000;
const HEAD_MAX = 256 * 1024;
const TAG_WINDOW = 4096;

export type LinkMetadata = {
  title: string;
  description: string;
  siteName: string;
  publishedAt: string | null;
  language: string | null;
  imageUrl: string | null;
};

const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…",
  rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", laquo: "«", raquo: "»", copy: "©", reg: "®", trade: "™",
  aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", Aacute: "Á", Eacute: "É", Iacute: "Í",
  Oacute: "Ó", Uacute: "Ú", ntilde: "ñ", Ntilde: "Ñ", atilde: "ã", otilde: "õ", Atilde: "Ã", Otilde: "Õ",
  ccedil: "ç", Ccedil: "Ç", agrave: "à", egrave: "è", acirc: "â", ecirc: "ê", ocirc: "ô", uuml: "ü", ouml: "ö", auml: "ä",
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (match, body: string) => {
    if (body[0] === "#") {
      const code = body[1]!.toLowerCase() === "x" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code < 1 || code > 0x10ffff || (code >= 0xd800 && code < 0xe000)) return "";
      return String.fromCodePoint(code);
    }
    return NAMED[body] ?? match;
  });
}

/** Plain text: tags removed, entities decoded, whitespace collapsed, length capped. */
export function cleanText(value: string | undefined | null, max: number): string {
  if (!value) return "";
  // Decode first so entity-encoded tags are stripped too, then strip again to be safe.
  const stripped = decodeEntities(value.replace(/<[^>]*>/g, " ")).replace(/<[^>]*>/g, " ");
  return stripped.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

/** Linear scan for `<name ...>` tags: each one must close within TAG_WINDOW chars. */
function findTags(head: string, name: string): string[] {
  const lower = head.toLowerCase();
  const open = `<${name}`;
  const tags: string[] = [];
  let from = 0;
  for (;;) {
    const start = lower.indexOf(open, from);
    if (start < 0) break;
    const after = lower.charAt(start + open.length);
    if (after !== "" && !/[\s>/]/.test(after)) {
      from = start + open.length;
      continue;
    }
    let end = -1;
    let quote = "";
    const limit = Math.min(head.length, start + TAG_WINDOW);
    for (let i = start + open.length; i < limit; i += 1) {
      const ch = head[i]!;
      if (quote) {
        if (ch === quote) quote = "";
      } else if (ch === '"' || ch === "'") quote = ch;
      else if (ch === ">") {
        end = i;
        break;
      }
    }
    if (end < 0) {
      from = start + open.length;
      continue;
    }
    tags.push(head.slice(start, end + 1));
    from = end + 1;
  }
  return tags;
}

function parseAttrs(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([^\s=\/>"'<]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  let m: RegExpExecArray | null;
  const inner = tag.replace(/^<\w+/, "");
  while ((m = re.exec(inner))) {
    const key = m[1]!.toLowerCase();
    if (!(key in attrs)) attrs[key] = m[2] ?? m[3] ?? m[4] ?? "";
  }
  return attrs;
}

function toIso(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const date = new Date(value.trim());
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function findJsonLdDate(node: unknown, depth = 0): string | null {
  if (!node || depth > 6) return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findJsonLdDate(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (typeof node === "object") {
    const obj = node as Record<string, unknown>;
    const direct = toIso(obj.datePublished);
    if (direct) return direct;
    return findJsonLdDate(obj["@graph"], depth + 1);
  }
  return null;
}

function resolveHttpUrl(value: string | undefined, base: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(decodeEntities(value.trim()), base);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

export function parseLinkMetadata(html: string, baseUrl: string): LinkMetadata {
  const capped = html.slice(0, HEAD_MAX);
  const headEnd = capped.search(/<\/head\s*>/i);
  const bodyStart = capped.search(/<body[\s>]/i);
  const head = headEnd >= 0 ? capped.slice(0, headEnd) : bodyStart >= 0 ? capped.slice(0, bodyStart) : capped;

  const meta: Record<string, string> = {};
  for (const tag of findTags(head, "meta")) {
    const attrs = parseAttrs(tag);
    const key = (attrs.property || attrs.name || attrs.itemprop || attrs["http-equiv"] || "").toLowerCase();
    if (key && attrs.content !== undefined && !(key in meta)) meta[key] = attrs.content;
  }

  let titleTag: string | undefined;
  const titleStart = head.toLowerCase().indexOf("<title");
  if (titleStart >= 0) {
    const open = head.indexOf(">", titleStart);
    const close = open >= 0 ? head.toLowerCase().indexOf("</title", open) : -1;
    if (open >= 0 && close >= 0 && open - titleStart <= TAG_WINDOW) titleTag = head.slice(open + 1, close);
  }
  const htmlTag = /<html\b[^>]*>/i.exec(html.slice(0, 5000))?.[0];
  const htmlAttrs = htmlTag ? parseAttrs(htmlTag) : {};

  let publishedAt = toIso(meta["article:published_time"]);
  if (!publishedAt) {
    // Linear scan (a lazy regex up to </script> is quadratic when closings are missing).
    const lowerHead = head.toLowerCase();
    let from = 0;
    for (const tag of findTags(head, "script")) {
      const tagStart = lowerHead.indexOf(tag.toLowerCase(), from);
      if (tagStart < 0) break;
      const bodyStart = tagStart + tag.length;
      const close = lowerHead.indexOf("</script", bodyStart);
      if (close < 0) break; // no closing tag left anywhere: stop.
      from = close;
      if (!/type\s*=\s*["']application\/ld\+json["']/i.test(tag)) continue;
      const body = head.slice(bodyStart, close);
      if (body.length > JSON_LD_MAX) continue;
      try {
        publishedAt = findJsonLdDate(JSON.parse(body));
      } catch {
        // Malformed JSON-LD is common; ignore it.
      }
      if (publishedAt) break;
    }
  }
  if (!publishedAt) {
    const timeTag = findTags(head, "time")[0];
    publishedAt = timeTag ? toIso(parseAttrs(timeTag).datetime) : null;
  }

  let host = "";
  try {
    host = new URL(baseUrl).hostname.replace(/^www\./i, "");
  } catch {
    // Keep empty.
  }
  const language = (htmlAttrs.lang || htmlAttrs["xml:lang"] || meta["og:locale"] || meta["content-language"] || "").trim();

  return {
    title: cleanText(meta["og:title"] || meta["twitter:title"] || titleTag, LINK_TITLE_MAX),
    description: cleanText(meta["og:description"] || meta.description || meta["twitter:description"], LINK_DESCRIPTION_MAX),
    siteName: cleanText(meta["og:site_name"], LINK_SITE_MAX) || host.slice(0, LINK_SITE_MAX),
    publishedAt,
    language: language.replace(/[<>]/g, "") ? language.replace(/[<>]/g, "").slice(0, 20) : null,
    imageUrl: resolveHttpUrl(meta["og:image:secure_url"] || meta["og:image"] || meta["twitter:image"], baseUrl),
  };
}
