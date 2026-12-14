const MAX = 160;

/** Strip tags/entities and collapse whitespace. */
export function plainText(input: string | undefined | null): string {
  return (input ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&[a-z]+;|&#\d+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** First sentence(s) of text, at most `max` chars, cut at a word boundary. */
export function excerptFrom(input: string | undefined | null, max = MAX): string {
  const text = plainText(input);
  if (text.length <= max) return text;
  const sentence = /^(.{40,}?[.!?。])(\s|$)/.exec(text);
  if (sentence && sentence[1].length <= max) return sentence[1];
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > 40 ? cut.slice(0, space) : cut).replace(/[,;:\s]+$/, "")}…`;
}

/**
 * Keeps an admin-provided description; derives one from existing text when it is
 * empty or just repeats the title.
 */
export function pickDescription(
  stored: string | undefined | null,
  title: string,
  ...fallbacks: Array<string | undefined | null>
): string {
  const own = plainText(stored);
  const norm = (s: string) => s.toLowerCase().replace(/\s*\|\s*oboya.*$/i, "").trim();
  if (own && norm(own) !== norm(title)) return excerptFrom(own);
  for (const text of fallbacks) {
    const derived = excerptFrom(text);
    if (derived && norm(derived) !== norm(title)) return derived;
  }
  return excerptFrom(own);
}
