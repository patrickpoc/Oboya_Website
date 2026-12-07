export interface SplitPrice {
  /** Currency symbol and whole part, e.g. "$1,234". */
  integer: string;
  /** Decimal separator and digits, e.g. ".50" (empty when none). */
  decimals: string;
  /** Anything after the number, e.g. " €". */
  suffix: string;
}

/** Splits the output of formatShopPrice so decimals can be rendered smaller. */
export function splitPrice(formatted: string): SplitPrice {
  const match = /^(.*\d)([.,]\d{2,3})(\D*)$/.exec(formatted);
  if (!match) return { integer: formatted, decimals: "", suffix: "" };
  return { integer: match[1], decimals: match[2], suffix: match[3] };
}
