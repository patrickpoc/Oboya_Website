/**
 * Structured logistics data (per unit, per case, per pallet) used for future freight
 * calculation. Pure and client-safe; shared by the admin editor, validation, bulk
 * import/update and the public product API. Volume is derived, never stored.
 */

export interface LogisticsDims {
  lengthCm?: number;
  widthCm?: number;
  heightCm?: number;
  grossWeightKg?: number;
  netWeightKg?: number;
}

export interface ProductLogistics {
  unit?: LogisticsDims;
  case?: LogisticsDims & { unitsPerCase?: number };
  pallet?: LogisticsDims & { casesPerPallet?: number; palletType?: string; stackable?: boolean };
  /** HS / NCM tariff code, digits with optional dots (e.g. 3917.40.00). */
  hsCode?: string;
  /** ISO 3166-1 alpha-2, upper case. */
  countryOfOrigin?: string;
}

export const LOGISTICS_MAX_DIM_CM = 10000;
export const LOGISTICS_MAX_WEIGHT_KG = 100000;
export const LOGISTICS_MAX_COUNT = 1000000;
export const LOGISTICS_MAX_PALLET_TYPE = 60;
const HS_CODE_RE = /^\d{4}(?:\.?\d{2}){0,3}$/;
const ISO2_RE = /^[A-Z]{2}$/;

const DIM_KEYS = ["lengthCm", "widthCm", "heightCm", "grossWeightKg", "netWeightKg"] as const;
const TIERS = ["unit", "case", "pallet"] as const;
type Tier = (typeof TIERS)[number];
const COUNT_KEY: Partial<Record<Tier, "unitsPerCase" | "casesPerPallet">> = {
  case: "unitsPerCase",
  pallet: "casesPerPallet",
};

function num(value: unknown): number | undefined {
  if (value === "" || value == null || typeof value === "boolean") return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

function round(n: number, digits = 3) {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

function obj(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Keeps only valid values; drops empty tiers. Never throws. */
export function normalizeLogistics(value: unknown): ProductLogistics {
  const raw = obj(value);
  if (!raw) return {};
  const out: Record<string, unknown> = {};
  for (const tier of TIERS) {
    const src = obj(raw[tier]);
    if (!src) continue;
    const t: Record<string, unknown> = {};
    for (const key of DIM_KEYS) {
      const n = num(src[key]);
      if (n !== undefined) t[key] = round(n);
    }
    const countKey = COUNT_KEY[tier];
    if (countKey) {
      const n = num(src[countKey]);
      if (n !== undefined && n >= 1) t[countKey] = Math.floor(n);
    }
    if (tier === "pallet") {
      const type = typeof src.palletType === "string" ? src.palletType.trim() : "";
      if (type) t.palletType = type.slice(0, LOGISTICS_MAX_PALLET_TYPE);
      if (typeof src.stackable === "boolean") t.stackable = src.stackable;
    }
    if (Object.keys(t).length > 0) out[tier] = t;
  }
  const hs = typeof raw.hsCode === "string" ? raw.hsCode.trim() : "";
  if (hs) out.hsCode = hs;
  const country = typeof raw.countryOfOrigin === "string" ? raw.countryOfOrigin.trim().toUpperCase() : "";
  if (country) out.countryOfOrigin = country;
  return out as ProductLogistics;
}

export function isLogisticsEmpty(value: unknown): boolean {
  return Object.keys(normalizeLogistics(value)).length === 0;
}

/** L x W x H in m3, or null unless all three dimensions are set and positive. */
export function computeVolumeM3(dims: LogisticsDims | undefined | null): number | null {
  const l = dims?.lengthCm;
  const w = dims?.widthCm;
  const h = dims?.heightCm;
  if (!l || !w || !h) return null;
  return round((l * w * h) / 1_000_000, 6);
}

/** First error message for raw (un-normalized) input, or null. */
export function validateLogistics(value: unknown): string | null {
  if (value == null) return null;
  const raw = obj(value);
  if (!raw) return "Logistics must be an object.";
  for (const tier of TIERS) {
    if (raw[tier] == null) continue;
    const src = obj(raw[tier]);
    if (!src) return `Logistics ${tier} must be an object.`;
    for (const key of DIM_KEYS) {
      if (src[key] == null || src[key] === "") continue;
      const n = num(src[key]);
      const max = key.endsWith("Cm") ? LOGISTICS_MAX_DIM_CM : LOGISTICS_MAX_WEIGHT_KG;
      if (n === undefined || n > max) return `Logistics ${tier} ${key} must be a number from 0 to ${max}.`;
    }
    const net = num(src.netWeightKg);
    const gross = num(src.grossWeightKg);
    if (net !== undefined && gross !== undefined && net > gross) {
      return `Logistics ${tier} net weight cannot exceed gross weight.`;
    }
    const countKey = COUNT_KEY[tier];
    if (countKey && src[countKey] != null && src[countKey] !== "") {
      const n = num(src[countKey]);
      if (n === undefined || !Number.isInteger(n) || n < 1 || n > LOGISTICS_MAX_COUNT) {
        return `Logistics ${tier} ${countKey} must be a whole number from 1 to ${LOGISTICS_MAX_COUNT}.`;
      }
    }
    if (tier === "pallet") {
      if (src.palletType != null && (typeof src.palletType !== "string" || src.palletType.length > LOGISTICS_MAX_PALLET_TYPE)) {
        return `Pallet type must be text up to ${LOGISTICS_MAX_PALLET_TYPE} characters.`;
      }
      if (src.stackable != null && typeof src.stackable !== "boolean") return "Pallet stackable must be true or false.";
    }
  }
  if (raw.hsCode != null && raw.hsCode !== "") {
    if (typeof raw.hsCode !== "string" || !HS_CODE_RE.test(raw.hsCode.trim())) {
      return "HS/NCM code must be 4 to 10 digits (dots allowed, e.g. 3917.40.00).";
    }
  }
  if (raw.countryOfOrigin != null && raw.countryOfOrigin !== "") {
    if (typeof raw.countryOfOrigin !== "string" || !ISO2_RE.test(raw.countryOfOrigin.trim().toUpperCase())) {
      return "Logistics country of origin must be a 2-letter ISO code.";
    }
  }
  return null;
}

/** Flat spreadsheet columns <-> ProductLogistics (shared by bulk import and bulk update). */
export const LOGISTICS_COLUMNS = [
  "unit_length_cm", "unit_width_cm", "unit_height_cm", "unit_gross_kg", "unit_net_kg",
  "case_length_cm", "case_width_cm", "case_height_cm", "case_gross_kg", "case_net_kg", "units_per_case",
  "pallet_length_cm", "pallet_width_cm", "pallet_height_cm", "pallet_gross_kg", "pallet_net_kg",
  "cases_per_pallet", "pallet_type", "pallet_stackable", "hs_code", "origin_iso",
] as const;
export type LogisticsColumn = (typeof LOGISTICS_COLUMNS)[number];

const DIM_COLUMN_SUFFIX: Record<string, (typeof DIM_KEYS)[number]> = {
  length_cm: "lengthCm", width_cm: "widthCm", height_cm: "heightCm", gross_kg: "grossWeightKg", net_kg: "netWeightKg",
};

function parseBool(raw: string): boolean | undefined {
  const v = raw.trim().toLowerCase();
  if (["1", "true", "yes", "y", "sim", "si"].includes(v)) return true;
  if (["0", "false", "no", "n", "nao", "não"].includes(v)) return false;
  return undefined;
}

/**
 * Raw (un-normalized) logistics from cells; blank cells are skipped. Number-like cells
 * accept a comma decimal. Run validateLogistics on the result for errors.
 */
export function logisticsFromCells(cells: Partial<Record<string, string>>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const put = (tier: Tier, key: string, value: unknown) => {
    out[tier] = { ...(out[tier] as object), [key]: value };
  };
  for (const column of LOGISTICS_COLUMNS) {
    const raw = cells[column]?.trim();
    if (!raw) continue;
    const decimal = raw.replace(",", ".");
    const [tier, ...rest] = column.split("_");
    if ((tier === "unit" || tier === "case" || tier === "pallet") && DIM_COLUMN_SUFFIX[rest.join("_")]) {
      put(tier, DIM_COLUMN_SUFFIX[rest.join("_")], decimal);
    } else if (column === "units_per_case") put("case", "unitsPerCase", decimal);
    else if (column === "cases_per_pallet") put("pallet", "casesPerPallet", decimal);
    else if (column === "pallet_type") put("pallet", "palletType", raw);
    else if (column === "pallet_stackable") put("pallet", "stackable", parseBool(raw) ?? raw);
    else if (column === "hs_code") out.hsCode = raw;
    else if (column === "origin_iso") out.countryOfOrigin = raw;
  }
  return out;
}

/** Inverse of logisticsFromCells, for export / display. */
export function logisticsToCells(value: unknown): Partial<Record<LogisticsColumn, string>> {
  const l = normalizeLogistics(value);
  const cells: Partial<Record<LogisticsColumn, string>> = {};
  for (const tier of TIERS) {
    const src = (l[tier] ?? {}) as Record<string, unknown>;
    for (const [suffix, key] of Object.entries(DIM_COLUMN_SUFFIX)) {
      if (src[key] !== undefined) cells[`${tier}_${suffix}` as LogisticsColumn] = String(src[key]);
    }
  }
  if (l.case?.unitsPerCase !== undefined) cells.units_per_case = String(l.case.unitsPerCase);
  if (l.pallet?.casesPerPallet !== undefined) cells.cases_per_pallet = String(l.pallet.casesPerPallet);
  if (l.pallet?.palletType) cells.pallet_type = l.pallet.palletType;
  if (l.pallet?.stackable !== undefined) cells.pallet_stackable = l.pallet.stackable ? "yes" : "no";
  if (l.hsCode) cells.hs_code = l.hsCode;
  if (l.countryOfOrigin) cells.origin_iso = l.countryOfOrigin;
  return cells;
}

/** Stable string for change detection. */
export function logisticsFingerprint(value: unknown): string {
  return JSON.stringify(logisticsToCells(value));
}

/** Deep-merges `patch` over `base` per tier (patch values win), normalized. */
export function mergeLogistics(base: unknown, patch: unknown): ProductLogistics {
  const a = obj(base) ?? {};
  const b = obj(patch) ?? {};
  const merged: Record<string, unknown> = { ...a, ...b };
  for (const tier of TIERS) {
    if (a[tier] || b[tier]) merged[tier] = { ...(obj(a[tier]) ?? {}), ...(obj(b[tier]) ?? {}) };
  }
  return normalizeLogistics(merged);
}

/** Compact "key=value; ..." text for tables and diffs. */
export function logisticsSummary(value: unknown): string {
  return Object.entries(logisticsToCells(value))
    .map(([key, cell]) => `${key}=${cell}`)
    .join("; ");
}
