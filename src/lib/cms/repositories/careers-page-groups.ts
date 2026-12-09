import {
  CAREERS_PAGE_DEFAULT_OPTION_LABELS,
  CAREERS_PAGE_TEXT_KEYS,
} from "@/lib/cms/repositories/careers-page-defaults";

/** Admin sections; every text key belongs to exactly one section (by key prefix). */
export const CAREERS_PAGE_GROUP_IDS = [
  "seo",
  "intro",
  "why",
  "board",
  "filters",
  "detail",
  "apply",
  "thanks",
] as const;
export type CareersPageGroupId = (typeof CAREERS_PAGE_GROUP_IDS)[number];

const PREFIXES: Array<[CareersPageGroupId, string[]]> = [
  ["seo", ["meta"]],
  ["intro", ["intro"]],
  ["why", ["why", "photoAlt"]],
  ["filters", ["filter"]],
  ["board", ["boardTitle", "search", "clearFilters", "activeFilters", "removeFilter", "empty", "cardViewOpening"]],
  ["detail", ["breadcrumb", "detail", "section", "share", "other", "notFound"]],
  ["apply", ["apply", "form", "field", "status", "success"]],
  ["thanks", ["thanks"]],
];

export function careersPageGroupOf(key: string): CareersPageGroupId {
  const hit = PREFIXES.find(([, ps]) => ps.some((p) => key.startsWith(p)));
  if (!hit) throw new Error(`Careers page key without group: ${key}`);
  return hit[0];
}

export const CAREERS_PAGE_GROUP_KEYS: Record<CareersPageGroupId, string[]> = Object.fromEntries(
  CAREERS_PAGE_GROUP_IDS.map((g) => [g, CAREERS_PAGE_TEXT_KEYS.filter((k) => careersPageGroupOf(k) === g)])
) as Record<CareersPageGroupId, string[]>;

/** Option label groups edited next to their section. */
export const CAREERS_PAGE_GROUP_OPTIONS: Partial<
  Record<CareersPageGroupId, Array<keyof typeof CAREERS_PAGE_DEFAULT_OPTION_LABELS>>
> = {
  // Department / employment type / seniority labels live in the managed lists (Careers -> Filters & options).
  filters: ["salary"],
  detail: ["workModel"],
  apply: ["heardFrom", "workAuthorization", "languageLevel"],
};
