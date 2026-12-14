import {
  computeVolumeM3,
  mergeLogistics,
  normalizeLogistics,
  type LogisticsDims,
  type ProductLogistics,
} from "@/lib/shop/product-logistics";
import type { ProductColorVariant, ProductSpec, ShopProduct, StockStatus } from "@/lib/shop/types";

export type LogisticsRowId =
  | "unitsPerCase"
  | "casesPerPallet"
  | "caseSize"
  | "caseWeight"
  | "caseVolume"
  | "palletType"
  | "palletSize"
  | "palletWeight"
  | "palletVolume"
  | "hsCode"
  | "origin";

export interface LogisticsRow {
  id: LogisticsRowId;
  value: string;
}

/** Product logistics with the selected variant's overrides applied (variant wins per field). */
export function resolveLogistics(
  product: Pick<ShopProduct, "logistics">,
  variant?: Pick<ProductColorVariant, "logistics"> | null
): ProductLogistics {
  return mergeLogistics(product.logistics, variant?.logistics);
}

function fmt(n: number, locale: string, max = 3) {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: max }).format(n);
}

/** "40 x 30 x 25 cm", or null unless all three sides are set. */
export function formatDimensions(dims: LogisticsDims | undefined, locale: string): string | null {
  const { lengthCm: l, widthCm: w, heightCm: h } = dims ?? {};
  if (!l || !w || !h) return null;
  return `${[l, w, h].map((n) => fmt(n, locale, 1)).join(" × ")} cm`;
}

/** Gross weight, else net weight, as "12.5 kg". */
export function formatWeight(dims: LogisticsDims | undefined, locale: string): string | null {
  const kg = dims?.grossWeightKg || dims?.netWeightKg;
  return kg ? `${fmt(kg, locale)} kg` : null;
}

export function formatVolume(dims: LogisticsDims | undefined, locale: string): string | null {
  const v = computeVolumeM3(dims);
  return v ? `${fmt(v, locale, 3)} m³` : null;
}

function originName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Display rows in a stable order; only filled values are returned. */
export function getLogisticsRows(value: unknown, locale: string): LogisticsRow[] {
  const l = normalizeLogistics(value);
  const rows: Array<[LogisticsRowId, string | null | undefined]> = [
    ["unitsPerCase", l.case?.unitsPerCase !== undefined ? fmt(l.case.unitsPerCase, locale) : null],
    ["casesPerPallet", l.pallet?.casesPerPallet !== undefined ? fmt(l.pallet.casesPerPallet, locale) : null],
    ["caseSize", formatDimensions(l.case, locale)],
    ["caseWeight", formatWeight(l.case, locale)],
    ["caseVolume", formatVolume(l.case, locale)],
    ["palletType", l.pallet?.palletType],
    ["palletSize", formatDimensions(l.pallet, locale)],
    ["palletWeight", formatWeight(l.pallet, locale)],
    ["palletVolume", formatVolume(l.pallet, locale)],
    ["hsCode", l.hsCode],
    ["origin", l.countryOfOrigin ? originName(l.countryOfOrigin, locale) : null],
  ];
  return rows.flatMap(([id, v]) => (v ? [{ id, value: v }] : []));
}

/** Counts for the short card line ("240/case · 30 cases/pallet"). */
export function getCardLogisticsCounts(value: unknown) {
  const l = normalizeLogistics(value);
  return { unitsPerCase: l.case?.unitsPerCase, casesPerPallet: l.pallet?.casesPerPallet };
}

const PACKAGING_SPEC_RE =
  /pack|pallet|palet|dimens|weight|peso|embal|empaque|empaqu|caixa|caja|carton|cartón|units?\s*(per|\/)|unidades|volume|volumen|包装|托盘|栈板|尺寸|重量|体积|装箱|箱/i;

export function isPackagingSpec(spec: ProductSpec): boolean {
  return PACKAGING_SPEC_RE.test(spec.label);
}

/** Packaging/pallet/dimension/weight specs first (original order kept inside each group). */
export function prioritizePackagingSpecs(specs: ProductSpec[]): { specs: ProductSpec[]; highlighted: number } {
  const hits = specs.filter(isPackagingSpec);
  if (hits.length === 0 || hits.length === specs.length) return { specs, highlighted: 0 };
  return { specs: [...hits, ...specs.filter((s) => !isPackagingSpec(s))], highlighted: hits.length };
}

/** i18n key suffix for the stock badge; null for the default in-stock state, unknown or sold on request. */
export function getStockBadgeKey(
  status: StockStatus | string | undefined,
  isQuote: boolean
): "limitedStock" | "stockOnRequest" | null {
  // "in_stock" is the default for almost every product, so it is never shown (false promise).
  if (isQuote) return null;
  if (status === "limited") return "limitedStock";
  if (status === "on_request") return "stockOnRequest";
  return null;
}

/** true/false when a concrete market is selected; null for All countries or no data. */
export function isAvailableInCountry(
  product: Pick<ShopProduct, "enabledCountries" | "availability">,
  countryCode: string | null
): boolean | null {
  if (!countryCode || countryCode === "all") return null;
  const map = product.enabledCountries ?? product.availability;
  if (!map || Object.keys(map).length === 0) return null;
  return Boolean(map[countryCode]);
}
