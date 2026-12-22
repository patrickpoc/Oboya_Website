/** Pure validation for the payments admin API (no secrets ever accepted here). */

export const EXCLUDABLE_TYPES = ["credit_card", "debit_card", "ticket", "bank_transfer", "atm", "account_money", "prepaid_card"] as const;
export const ROUTE_MATCH_TYPES = ["auto", "sku", "product", "variant"] as const;
export type RouteMatchInput = (typeof ROUTE_MATCH_TYPES)[number];
export const MAX_BULK_ROUTES = 500;

export type AccountPatch = {
  enabled?: boolean;
  environment?: "test" | "live";
  statement_descriptor?: string;
  legal_entity_name?: string;
  tax_id?: string;
  is_default?: true;
  is_mixed_cart_account?: true;
  settings?: Record<string, unknown>;
};

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isUuid = (v: unknown): v is string =>
  typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export { isUuid };

function intIn(value: unknown, min: number, max: number): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max ? value : null;
}

/** Going live (environment=live) or enabling an account that is live is Super Admin only. */
export function patchNeedsSuperAdmin(patch: AccountPatch, currentEnvironment: "test" | "live"): boolean {
  if (patch.environment === "live") return true;
  return patch.enabled === true && (patch.environment ?? currentEnvironment) === "live";
}

export function parseAccountPatch(body: unknown): Result<AccountPatch> {
  if (!isRecord(body)) return { ok: false, error: "Invalid body" };
  const out: AccountPatch = {};
  if ("enabled" in body) {
    if (typeof body.enabled !== "boolean") return { ok: false, error: "enabled must be boolean" };
    out.enabled = body.enabled;
  }
  if ("environment" in body) {
    if (body.environment !== "test" && body.environment !== "live") return { ok: false, error: "environment must be test or live" };
    out.environment = body.environment;
  }
  if ("statement_descriptor" in body) {
    const v = typeof body.statement_descriptor === "string" ? body.statement_descriptor.trim() : null;
    if (v === null || v.length > 13 || /[^\x20-\x7E]/.test(v)) return { ok: false, error: "statement_descriptor must be up to 13 ASCII characters" };
    out.statement_descriptor = v;
  }
  for (const [key, max] of [["legal_entity_name", 200], ["tax_id", 40]] as const) {
    if (key in body) {
      const v = typeof body[key] === "string" ? (body[key] as string).trim() : null;
      if (v === null || v.length > max) return { ok: false, error: `${key} is invalid` };
      out[key] = v;
    }
  }
  for (const key of ["is_default", "is_mixed_cart_account"] as const) {
    if (key in body) {
      if (body[key] !== true) return { ok: false, error: `${key} can only be set to true (pick another account to move it)` };
      out[key] = true;
    }
  }
  if ("settings" in body) {
    if (!isRecord(body.settings)) return { ok: false, error: "settings must be an object" };
    const s = body.settings;
    const settings: Record<string, unknown> = {};
    const ranges: Array<[string, number, number]> = [
      ["installments_max", 1, 12],
      ["boleto_expiration_days", 1, 30],
      ["pix_expiration_minutes", 1, 1440],
      ["preference_expiration_minutes", 10, 1440],
    ];
    for (const [key, min, max] of ranges) {
      if (!(key in s)) continue;
      const v = intIn(s[key], min, max);
      if (v === null) return { ok: false, error: `${key} must be an integer ${min}-${max}` };
      settings[key] = v;
    }
    if ("excluded_payment_types" in s) {
      const list = s.excluded_payment_types;
      if (!Array.isArray(list) || !list.every((id) => (EXCLUDABLE_TYPES as readonly string[]).includes(String(id)))) {
        return { ok: false, error: "excluded_payment_types contains an unknown type" };
      }
      settings.excluded_payment_types = [...new Set(list.map(String))];
    }
    out.settings = settings;
  }
  if (Object.keys(out).length === 0) return { ok: false, error: "Nothing to update" };
  return { ok: true, value: out };
}

export type RouteInput = {
  accountId: string;
  matchType: RouteMatchInput;
  values: string[];
  priority: number;
  notes: string | null;
};

/** Accepts `value` (single) or `values` (array) or `bulk` (pasted text split on newlines, commas, semicolons, tabs). */
export function parseRouteInput(body: unknown): Result<RouteInput> {
  if (!isRecord(body)) return { ok: false, error: "Invalid body" };
  if (!isUuid(body.accountId)) return { ok: false, error: "accountId is invalid" };
  const matchType = (body.matchType ?? "auto") as RouteMatchInput;
  if (!ROUTE_MATCH_TYPES.includes(matchType)) return { ok: false, error: "matchType is invalid" };
  let raw: string[] = [];
  if (typeof body.value === "string") raw = [body.value];
  else if (Array.isArray(body.values)) raw = body.values.map(String);
  else if (typeof body.bulk === "string") raw = body.bulk.split(/[\n\r,;\t]+/);
  const values = [...new Set(raw.map((v) => v.trim()).filter(Boolean))];
  if (values.length === 0) return { ok: false, error: "No SKUs provided" };
  if (values.length > MAX_BULK_ROUTES) return { ok: false, error: `At most ${MAX_BULK_ROUTES} SKUs per request` };
  if (values.some((v) => v.length > 120)) return { ok: false, error: "A value is longer than 120 characters" };
  const priority = body.priority === undefined ? 0 : intIn(body.priority, -1000, 1000);
  if (priority === null) return { ok: false, error: "priority must be an integer -1000..1000" };
  const notes = typeof body.notes === "string" && body.notes.trim() ? body.notes.trim() : null;
  if (notes && notes.length > 500) return { ok: false, error: "notes is too long" };
  return { ok: true, value: { accountId: body.accountId, matchType, values, priority, notes } };
}

export type CatalogHit = { productId: string; variantId: string | null; sku: string };

export type ResolvedRoute = { matchType: "sku" | "product" | "variant"; matchValue: string };

/** Maps a typed value to the exact rule key the routing code compares (parent/variant SKU or product id). */
export function resolveRouteValue(
  matchType: RouteMatchInput,
  value: string,
  catalog: { bySku: Map<string, CatalogHit>; productIds: Set<string> }
): Result<ResolvedRoute> {
  if (matchType === "product") {
    return catalog.productIds.has(value) ? { ok: true, value: { matchType: "product", matchValue: value } } : { ok: false, error: "unknown_product" };
  }
  const hit = catalog.bySku.get(value.trim().toLowerCase());
  if (!hit) return { ok: false, error: "unknown_sku" };
  const actual = hit.variantId ? "variant" : "sku";
  if (matchType !== "auto" && matchType !== actual) return { ok: false, error: "wrong_type" };
  return { ok: true, value: { matchType: actual, matchValue: hit.sku } };
}
