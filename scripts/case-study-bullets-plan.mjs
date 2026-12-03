/**
 * Pure planning step for scripts/seed-case-study-bullets.mjs (unit-tested).
 * Mirrors normalizeResultBullets in src/lib/cms/repositories/case-studies-repository.ts; keep in sync.
 */
export const LOCALES = ["en", "pt-BR", "es", "zh-CN"];
export const MAX_BULLETS = 6;
export const MAX_LENGTH = 160;

const clip = (v) => (typeof v === "string" ? v.trim().slice(0, MAX_LENGTH).trim() : "");

/** Problems (too many bullets / too long) instead of silent cutting. */
export function bulletProblems(perLocale) {
  const problems = [];
  for (const l of LOCALES) {
    const arr = perLocale?.[l];
    if (!Array.isArray(arr)) continue;
    if (arr.length > MAX_BULLETS) problems.push(`${l}: ${arr.length} bullets (max ${MAX_BULLETS})`);
    arr.forEach((v, i) => {
      const len = typeof v === "string" ? v.trim().length : 0;
      if (len > MAX_LENGTH) problems.push(`${l} #${i + 1}: ${len} chars (max ${MAX_LENGTH})`);
    });
  }
  return problems;
}

/** mapping value ({en:[..],...}) -> ordered LocalizedString[]; bullets are index-aligned across locales. */
export function buildBullets(perLocale) {
  const len = Math.max(0, ...LOCALES.map((l) => (Array.isArray(perLocale?.[l]) ? perLocale[l].length : 0)));
  const out = [];
  for (let i = 0; i < len; i++) {
    const item = Object.fromEntries(LOCALES.map((l) => [l, clip(perLocale?.[l]?.[i])]));
    if (LOCALES.some((l) => item[l])) out.push(item);
  }
  return out.slice(0, MAX_BULLETS);
}

// Compare locale by locale: Postgres jsonb reorders object keys, so a plain
// JSON.stringify comparison would report stored bullets as changed.
const norm = (list) => (Array.isArray(list) ? list : []).map((item) => LOCALES.map((l) => item?.[l] ?? ""));
const same = (a, b) => JSON.stringify(norm(a)) === JSON.stringify(norm(b));

/**
 * @returns {{ next: any[], rows: {key:string, action:"update"|"unchanged"|"not-found"|"invalid", note?:string}[] }}
 * Only `resultBullets` of matching studies (by id, then slug) is set; everything else is untouched.
 */
export function planBulletUpdates(/** @type {any[]} */ studies, /** @type {any} */ mapping) {
  const rows = [];
  const patches = new Map();
  for (const [key, perLocale] of Object.entries(mapping ?? {})) {
    const idx = studies.findIndex((s) => s?.id === key);
    const at = idx >= 0 ? idx : studies.findIndex((s) => s?.slug === key);
    if (at < 0) {
      rows.push({ key, action: "not-found" });
      continue;
    }
    const problems = bulletProblems(perLocale);
    if (problems.length) {
      rows.push({ key, action: "invalid", note: problems.join("; ") });
      continue;
    }
    const bullets = buildBullets(perLocale);
    if (!bullets.length) {
      rows.push({ key, action: "invalid", note: "no non-empty bullets" });
      continue;
    }
    if (same(studies[at].resultBullets, bullets)) {
      rows.push({ key, action: "unchanged" });
      continue;
    }
    patches.set(at, bullets);
    rows.push({ key, action: "update", note: `${bullets.length} bullet(s)` });
  }
  const next = studies.map((s, i) => (patches.has(i) ? { ...s, resultBullets: patches.get(i) } : s));
  return { next, rows };
}
