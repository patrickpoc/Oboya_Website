export type PickerCountry = { code: string; name: string; dial: string; alt?: string };

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

/** Filters by localized/English name, ISO code or calling code ("+55", "55"); best matches first, otherwise keeps order. */
export function searchCountries<T extends PickerCountry>(list: T[], query: string): T[] {
  const q = fold(query);
  if (!q) return list;
  const digits = q.replace(/^\+/, "");
  const dialQuery = /^\+?\d+$/.test(q);
  const scored: [number, T][] = [];
  for (const c of list) {
    const name = fold(c.name);
    const alt = c.alt ? fold(c.alt) : "";
    const code = c.code.toLowerCase();
    let s = 0;
    if (dialQuery) s = c.dial.slice(1) === digits ? 1 : c.dial.slice(1).startsWith(digits) ? 3 : 0;
    else if (code === q) s = 1;
    else if (name.startsWith(q) || alt.startsWith(q)) s = 2;
    else if (name.split(/[\s-]+/).some((w) => w.startsWith(q)) || alt.includes(q) || name.includes(q)) s = 4;
    if (s) scored.push([s, c]);
  }
  return scored.sort((a, b) => a[0] - b[0]).map(([, c]) => c); // stable sort keeps alphabetical order within a rank
}
