import type { CmsLocale, LocalizedString } from "@/lib/cms/types";

/**
 * Admin-managed careers option lists (Careers -> Filters & options).
 * Client-safe: no server-only imports. Stored as the `careers-options` CMS document.
 */
export const CAREERS_OPTION_LIST_KEYS = ["country", "department", "employmentType", "seniority"] as const;
export type CareersOptionListKey = (typeof CAREERS_OPTION_LIST_KEYS)[number];

export type CareersOptionItem = {
  /** Stored on cms_job_openings (ISO alpha-2 for countries, snake_case key otherwise). Immutable. */
  id: string;
  /** Blank locales fall back to English (countries: blank falls back to the localized country name). */
  label: LocalizedString;
  hidden: boolean;
};

export type CareersOptions = {
  lists: Record<CareersOptionListKey, CareersOptionItem[]>;
  /** Public page filter on/off. */
  filters: Record<CareersOptionListKey, boolean>;
  updatedAt: string;
};

export const CAREERS_OPTIONS_MAX_ITEMS = 100;
const LOCALES: CmsLocale[] = ["en", "pt-BR", "es", "zh-CN"];
const BLANK: LocalizedString = { en: "", "pt-BR": "", es: "", "zh-CN": "" };
const L = (en: string, pt: string, es: string, zh: string): LocalizedString => ({ en, "pt-BR": pt, es, "zh-CN": zh });

type Seed = [id: string, label: LocalizedString, hidden?: boolean];
const seed = (rows: Seed[]): CareersOptionItem[] =>
  rows.map(([id, label, hidden]) => ({ id, label, hidden: hidden === true }));

export const CAREERS_OPTIONS_DEFAULT_LISTS: Record<CareersOptionListKey, CareersOptionItem[]> = {
  country: seed(
    ["BR", "US", "CO", "MX", "PE", "EC", "PL", "SE", "ET", "DK", "NL", "GB", "ZA", "KE"].map((c) => [c, { ...BLANK }])
  ),
  department: seed([
    ["finance", L("Finance", "Finanças", "Finanzas", "财务")],
    ["sales_business_development", L("Sales & Business Development", "Vendas e Desenvolvimento de Negócios", "Ventas y Desarrollo de Negocios", "销售与业务拓展")],
    ["logistics_operations", L("Logistics & Operations", "Logística e Operações", "Logística y Operaciones", "物流与运营")],
    ["pr_marketing", L("PR & Marketing", "Relações Públicas e Marketing", "Relaciones Públicas y Marketing", "公关与市场营销")],
  ]),
  employmentType: seed([
    ["full_time", L("Full-time", "Tempo integral", "Tiempo completo", "全职")],
    ["freelance", L("Freelance", "Freelancer", "Freelance", "自由职业")],
    ["part_time", L("Part-time", "Meio período", "Medio tiempo", "兼职"), true],
    ["contract", L("Contract", "Prestação de serviços", "Por contrato", "合同制"), true],
    ["temporary", L("Temporary", "Temporário", "Temporal", "临时"), true],
    ["internship", L("Internship", "Estágio", "Prácticas", "实习"), true],
    ["apprenticeship", L("Apprenticeship", "Aprendiz", "Aprendizaje", "学徒"), true],
  ]),
  seniority: seed([
    ["junior", L("Junior", "Júnior", "Junior", "初级")],
    ["specialist", L("Specialist", "Especialista", "Especialista", "专员")],
    ["senior", L("Senior", "Sênior", "Senior", "高级")],
    ["manager", L("Manager", "Gerente", "Gerente", "经理")],
    ["director", L("Director", "Diretor", "Director", "总监")],
    ["intern", L("Intern", "Estagiário", "Practicante", "实习生"), true],
    ["mid", L("Mid-level", "Pleno", "Semi senior", "中级"), true],
    ["lead", L("Lead", "Liderança", "Líder", "负责人"), true],
    ["executive", L("Executive", "Executivo", "Ejecutivo", "高管"), true],
  ]),
};

/** Option id rules. Countries: ISO 3166-1 alpha-2. Others: lowercase snake_case, 1-64 chars. */
export function isValidOptionId(key: CareersOptionListKey, id: string): boolean {
  return key === "country" ? /^[A-Z]{2}$/.test(id) : /^[a-z0-9][a-z0-9_]{0,63}$/.test(id);
}

/** Normalizes a raw id (or an English label) into an option id; "" when impossible. */
export function toOptionId(key: CareersOptionListKey, raw: unknown): string {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (key === "country") {
    const code = text.toUpperCase();
    return /^[A-Z]{2}$/.test(code) ? code : "";
  }
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " ")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64)
    .replace(/_+$/g, "");
}

function normalizeLabel(raw: unknown): LocalizedString {
  const src = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out = { ...BLANK };
  for (const l of LOCALES) out[l] = typeof src[l] === "string" ? (src[l] as string).trim().slice(0, 120) : "";
  return out;
}

function normalizeList(key: CareersOptionListKey, raw: unknown): CareersOptionItem[] {
  if (!Array.isArray(raw)) return CAREERS_OPTIONS_DEFAULT_LISTS[key].map((i) => ({ ...i, label: { ...i.label } }));
  const seen = new Set<string>();
  const out: CareersOptionItem[] = [];
  for (const item of raw) {
    if (out.length >= CAREERS_OPTIONS_MAX_ITEMS) break;
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const id = toOptionId(key, r.id);
    if (!id || !isValidOptionId(key, id) || seen.has(id)) continue;
    const label = normalizeLabel(r.label);
    // Non-country options need at least an English label.
    if (key !== "country" && !label.en) continue;
    seen.add(id);
    out.push({ id, label, hidden: r.hidden === true });
  }
  return out;
}

/** Missing lists fall back to the seeded defaults; filters default to on. */
export function normalizeCareersOptions(input: unknown): CareersOptions {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const lists = (raw.lists && typeof raw.lists === "object" ? raw.lists : {}) as Record<string, unknown>;
  const filters = (raw.filters && typeof raw.filters === "object" ? raw.filters : {}) as Record<string, unknown>;
  const out: CareersOptions = {
    lists: {} as CareersOptions["lists"],
    filters: {} as CareersOptions["filters"],
    updatedAt:
      typeof raw.updatedAt === "string" && !Number.isNaN(Date.parse(raw.updatedAt))
        ? raw.updatedAt.slice(0, 40)
        : new Date().toISOString(),
  };
  for (const key of CAREERS_OPTION_LIST_KEYS) {
    out.lists[key] = normalizeList(key, lists[key]);
    out.filters[key] = filters[key] !== false;
  }
  return out;
}

export const defaultCareersOptions = (): CareersOptions => normalizeCareersOptions({});

/** Opening field that stores each list's value. */
export const OPENING_FIELD_BY_LIST = {
  country: "countryCode",
  department: "department",
  employmentType: "employmentType",
  seniority: "seniority",
} as const satisfies Record<CareersOptionListKey, string>;

type OpeningValues = Partial<Record<(typeof OPENING_FIELD_BY_LIST)[CareersOptionListKey], string | undefined>>;

/** Distinct values used by openings, per list. */
export function usedOptionValues(openings: OpeningValues[]): Record<CareersOptionListKey, Set<string>> {
  const out = {} as Record<CareersOptionListKey, Set<string>>;
  for (const key of CAREERS_OPTION_LIST_KEYS) out[key] = new Set();
  for (const o of openings) {
    for (const key of CAREERS_OPTION_LIST_KEYS) {
      const v = o[OPENING_FIELD_BY_LIST[key]];
      if (v) out[key].add(v);
    }
  }
  return out;
}

/** Used values the proposed lists no longer contain (deleting them is blocked). */
export function removedOptionsInUse(
  next: CareersOptions,
  used: Record<CareersOptionListKey, Set<string>>
): Array<{ list: CareersOptionListKey; id: string }> {
  const out: Array<{ list: CareersOptionListKey; id: string }> = [];
  for (const key of CAREERS_OPTION_LIST_KEYS) {
    const ids = new Set(next.lists[key].map((i) => i.id));
    for (const v of used[key]) if (!ids.has(v)) out.push({ list: key, id: v });
  }
  return out;
}

/**
 * Server-side check of an opening against the managed lists. Any listed value (hidden included) is accepted;
 * `previous` values are also accepted so a legacy value can stay on an opening it was already stored on.
 */
export function invalidOpeningOptions(
  options: CareersOptions,
  opening: OpeningValues,
  previous?: OpeningValues | null
): CareersOptionListKey[] {
  const bad: CareersOptionListKey[] = [];
  for (const key of CAREERS_OPTION_LIST_KEYS) {
    const field = OPENING_FIELD_BY_LIST[key];
    const v = opening[field];
    if (!v || v === previous?.[field]) continue;
    if (!options.lists[key].some((i) => i.id === v)) bad.push(key);
  }
  return bad;
}

/** Label in `locale`, falling back to English, then to `fallback` (countries: localized country name), then the id. */
export function optionLabel(item: CareersOptionItem, locale: string, fallback?: string): string {
  const l = item.label as unknown as Record<string, string>;
  return l[locale] || item.label.en || fallback || item.id;
}

const JSON_LD_EMPLOYMENT: Record<string, string> = {
  full_time: "FULL_TIME",
  freelance: "CONTRACTOR",
  part_time: "PART_TIME",
  contract: "CONTRACTOR",
  contractor: "CONTRACTOR",
  temporary: "TEMPORARY",
  internship: "INTERN",
  intern: "INTERN",
  volunteer: "VOLUNTEER",
  per_diem: "PER_DIEM",
};

/** schema.org JobPosting employmentType; unknown ids map to OTHER. */
export function jsonLdEmploymentType(id: string): string {
  return JSON_LD_EMPLOYMENT[id] ?? "OTHER";
}
