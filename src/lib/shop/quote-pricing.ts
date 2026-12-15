export type QuotePricing = "estimated" | "mixed" | "quote_only";

/** Aggregates quote lines; `lineTotal === null` marks a line priced by the sales team. Sample lines are never counted. */
export function summarizeQuoteLines(
  allLines: ReadonlyArray<{ lineTotal: number | null; sample?: boolean }>
): {
  pricedTotal: number;
  pendingCount: number;
  pricing: QuotePricing;
} {
  const lines = allLines.filter((line) => !line.sample);
  let pricedTotal = 0;
  let pendingCount = 0;
  for (const line of lines) {
    if (line.lineTotal === null) pendingCount += 1;
    else pricedTotal += line.lineTotal;
  }
  const pricing: QuotePricing =
    lines.length === 0 ? "quote_only" : pendingCount === 0 ? "estimated" : pendingCount === lines.length ? "quote_only" : "mixed";
  return { pricedTotal, pendingCount, pricing };
}
