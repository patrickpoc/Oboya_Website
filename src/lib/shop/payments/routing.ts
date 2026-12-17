import type { CartAllocation, EntityAllocation, PayableLine, PaymentAccount, SkuRoute } from "./types";

const TYPE_ORDER: Record<SkuRoute["matchType"], number> = { variant: 0, sku: 1, product: 2 };

const cents = (value: number) => Math.round(value * 100);

export type RoutingResult =
  | {
      ok: true;
      payee: PaymentAccount;
      mixed: boolean;
      allocation: CartAllocation;
      /** Rules pointing to another gateway/country: ignored, surfaced to the admin. */
      ignoredRules: SkuRoute[];
    }
  | { ok: false; reason: "market_not_supported" };

function matchRule(line: PayableLine, routes: SkuRoute[]): SkuRoute | null {
  const hits = routes.filter(
    (route) =>
      (route.matchType === "variant" && !!line.variantId && route.matchValue === line.sku) ||
      (route.matchType === "sku" && route.matchValue === line.sku) ||
      (route.matchType === "product" && route.matchValue === line.productId)
  );
  hits.sort((a, b) => TYPE_ORDER[a.matchType] - TYPE_ORDER[b.matchType] || b.priority - a.priority);
  return hits[0] ?? null;
}

const usable = (account: PaymentAccount | undefined): account is PaymentAccount =>
  !!account && account.enabled && account.configured;

/**
 * Owner = account named by the most specific SKU rule, else the market default. A line whose owner is disabled
 * or has no credentials is paid through the default account (owner still gets its share in the allocation).
 * One effective payee -> that account; several -> the mixed-cart account (default as fallback).
 */
export function resolveCartRouting(input: {
  lines: PayableLine[];
  gateway: PaymentAccount["gateway"];
  countryCode: string;
  accounts: PaymentAccount[];
  routes: SkuRoute[];
}): RoutingResult {
  const market = input.accounts.filter((a) => a.gateway === input.gateway && a.countryCode === input.countryCode);
  const byId = new Map(input.accounts.map((a) => [a.id, a]));
  const defaultAccount = market.find((a) => a.isDefault && usable(a));
  if (!defaultAccount) return { ok: false, reason: "market_not_supported" };

  const ignoredRules: SkuRoute[] = [];
  const owners = new Map<string, { account: PaymentAccount; amount: number; skus: string[] }>();
  const payees = new Set<string>();
  const routable = input.routes.filter((route) => {
    const account = byId.get(route.accountId);
    const same = !!account && account.gateway === input.gateway && account.countryCode === input.countryCode;
    if (!same) ignoredRules.push(route);
    return same;
  });

  let totalCents = 0;
  for (const line of input.lines) {
    const rule = matchRule(line, routable);
    const owner = (rule && byId.get(rule.accountId)) || defaultAccount;
    payees.add(usable(owner) ? owner.id : defaultAccount.id);
    const lineCents = cents((line.unitPrice ?? 0) * line.quantity);
    totalCents += lineCents;
    const entry = owners.get(owner.id) ?? { account: owner, amount: 0, skus: [] };
    entry.amount += lineCents;
    entry.skus.push(line.sku);
    owners.set(owner.id, entry);
  }

  const mixed = payees.size > 1;
  const mixedAccount = market.find((a) => a.isMixedCartAccount && usable(a)) ?? defaultAccount;
  const payee = mixed ? mixedAccount : byId.get([...payees][0]) ?? defaultAccount;
  // Settlement is needed whenever someone other than the payee owns part of the cart.
  const entities: EntityAllocation[] = [...owners.values()].map((entry) => ({
    accountSlug: entry.account.slug,
    legalEntityName: entry.account.legalEntityName,
    amount: entry.amount / 100,
    percent: totalCents > 0 ? Math.round((entry.amount / totalCents) * 10000) / 100 : 0,
    skus: entry.skus,
  }));
  const needsSettlement = mixed || entities.some((e) => e.accountSlug !== payee.slug);

  return {
    ok: true,
    payee,
    mixed: needsSettlement,
    allocation: { payeeAccountSlug: payee.slug, currency: payee.currency, total: totalCents / 100, mixed: needsSettlement, entities },
    ignoredRules,
  };
}
