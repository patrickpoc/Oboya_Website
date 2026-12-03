/**
 * Region targeting for Case Studies, Blog posts and Newsroom posts (news = blog posts).
 * Stored field: `regions?: { all: boolean; ids: RegionId[] }` on CmsCaseStudy / CmsBlogPost.
 * - `all: true` (default for missing/invalid data) = matches every region filter.
 * - `all: false` + `ids` = only those regions (fixed order, deduped).
 * - `all: false` with no valid ids collapses to all.
 * Public filter: read `item.regions`; use `matchesRegion` / `availableRegions` / `regionLabel`.
 * Client-safe (no React/server imports).
 * Region labels are code-level like `NAV_TEXT` (outside the messages/ i18n:check).
 */
export const REGION_IDS = ["africa", "asia", "europe", "latam-brazil", "north-america"] as const;
export type RegionId = (typeof REGION_IDS)[number];

export interface RegionSelection {
  all: boolean;
  ids: RegionId[];
}

export type RegionLocale = "en" | "pt-BR" | "es" | "zh-CN";

export const REGION_LABELS: Record<RegionId, Record<RegionLocale, string>> = {
  africa: { en: "Africa", "pt-BR": "África", es: "África", "zh-CN": "非洲" },
  asia: { en: "Asia", "pt-BR": "Ásia", es: "Asia", "zh-CN": "亚洲" },
  europe: { en: "Europe", "pt-BR": "Europa", es: "Europa", "zh-CN": "欧洲" },
  "latam-brazil": {
    en: "LATAM & Brazil",
    "pt-BR": "América Latina e Brasil",
    es: "LATAM y Brasil",
    "zh-CN": "拉丁美洲和巴西",
  },
  "north-america": { en: "North America", "pt-BR": "América do Norte", es: "Norteamérica", "zh-CN": "北美" },
};

export function regionLabel(id: RegionId, locale: string): string {
  const l = REGION_LABELS[id];
  return l[locale as RegionLocale] ?? l.en;
}

export const allRegions = (): RegionSelection => ({ all: true, ids: [] });

export function normalizeRegionSelection(raw: unknown): RegionSelection {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return allRegions();
  const r = raw as { all?: unknown; ids?: unknown };
  if (r.all !== false || !Array.isArray(r.ids)) return allRegions();
  const ids = REGION_IDS.filter((id) => (r.ids as unknown[]).includes(id));
  return ids.length ? { all: false, ids } : allRegions();
}

type WithRegions = { regions?: unknown };

/** All-regions items match every id; a null filter matches everything. */
export function matchesRegion(item: WithRegions, id: string | null | undefined): boolean {
  if (!id) return true;
  const sel = normalizeRegionSelection(item.regions);
  return sel.all || (sel.ids as string[]).includes(id);
}

/** Regions with at least one specific item, in fixed order. */
export function availableRegions(items: WithRegions[]): RegionId[] {
  const used = new Set<string>();
  for (const item of items) {
    const sel = normalizeRegionSelection(item.regions);
    if (!sel.all) sel.ids.forEach((i) => used.add(i));
  }
  return REGION_IDS.filter((id) => used.has(id));
}
