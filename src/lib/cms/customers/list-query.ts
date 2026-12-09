import { alnumUpper } from "@/lib/account/countries/validators";

/** Columns the admin list can show; order here is the default order. */
export const CUSTOMER_COLUMNS = [
  "customer",
  "country",
  "taxId",
  "type",
  "members",
  "openOrders",
  "lastActivity",
  "created",
  "status",
] as const;
export type CustomerColumn = (typeof CUSTOMER_COLUMNS)[number];

export const DEFAULT_CUSTOMER_COLUMNS: CustomerColumn[] = [
  "customer", "country", "taxId", "type", "members", "openOrders", "lastActivity", "status",
];
/** Always visible; cannot be hidden in the columns menu. */
export const LOCKED_CUSTOMER_COLUMNS: CustomerColumn[] = ["customer"];

export const CUSTOMER_SORTS = ["name", "country", "created", "lastActivity", "status"] as const;
export type CustomerSort = (typeof CUSTOMER_SORTS)[number];

export const CUSTOMER_SORT_COLUMN: Record<CustomerSort, string> = {
  name: "legal_name",
  country: "country_code",
  created: "created_at",
  lastActivity: "updated_at",
  status: "status",
};

export const CUSTOMER_PAGE_SIZES = [25, 50, 100] as const;
export const DEFAULT_CUSTOMER_PAGE_SIZE = 50;
export const MAX_CUSTOMER_SEARCH = 120;

export type CustomerListQuery = {
  q: string;
  country: string;
  type: "" | "company" | "individual";
  status: "" | "active" | "blocked";
  completeness: "" | "complete" | "incomplete";
  hasOrders: "" | "open" | "any" | "none";
  from: string;
  to: string;
  sort: CustomerSort;
  dir: "asc" | "desc";
  page: number;
  limit: number;
};

export const DEFAULT_CUSTOMER_QUERY: CustomerListQuery = {
  q: "",
  country: "",
  type: "",
  status: "",
  completeness: "",
  hasOrders: "",
  from: "",
  to: "",
  sort: "lastActivity",
  dir: "desc",
  page: 1,
  limit: DEFAULT_CUSTOMER_PAGE_SIZE,
};

/** Filter keys that are mirrored in the URL and in saved views (page excluded). */
export const CUSTOMER_FILTER_KEYS = [
  "q", "country", "type", "status", "completeness", "hasOrders", "from", "to",
] as const satisfies readonly (keyof CustomerListQuery)[];

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const COUNTRY = /^[A-Za-z]{2}$/;

/** `YYYY-MM-DD` that also exists on the calendar (rejects 2026-99-99). */
export function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const d = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

const oneOf = <T extends string>(value: string | null, allowed: readonly T[], fallback: T): T =>
  value !== null && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;

/** Parses and clamps every list parameter; unknown values fall back to defaults (never throws). */
export function parseCustomerListQuery(
  params: URLSearchParams | Record<string, string | undefined>
): CustomerListQuery {
  const get = (key: string): string | null =>
    params instanceof URLSearchParams ? params.get(key) : (params[key] ?? null);

  const page = Math.max(1, Math.min(10_000, Math.trunc(Number(get("page")) || 1)));
  const rawLimit = Math.trunc(Number(get("limit")) || DEFAULT_CUSTOMER_PAGE_SIZE);
  const limit = (CUSTOMER_PAGE_SIZES as readonly number[]).includes(rawLimit)
    ? rawLimit
    : DEFAULT_CUSTOMER_PAGE_SIZE;
  const country = (get("country") ?? "").trim();
  const from = get("from") ?? "";
  const to = get("to") ?? "";

  return {
    q: (get("q") ?? "").trim().slice(0, MAX_CUSTOMER_SEARCH),
    country: COUNTRY.test(country) ? country.toUpperCase() : "",
    type: oneOf(get("type"), ["", "company", "individual"], ""),
    status: oneOf(get("status"), ["", "active", "blocked"], ""),
    completeness: oneOf(get("completeness"), ["", "complete", "incomplete"], ""),
    hasOrders: oneOf(get("hasOrders"), ["", "open", "any", "none"], ""),
    from: isIsoDate(from) ? from : "",
    to: isIsoDate(to) ? to : "",
    sort: oneOf(get("sort"), CUSTOMER_SORTS, DEFAULT_CUSTOMER_QUERY.sort),
    dir: oneOf(get("dir"), ["asc", "desc"], DEFAULT_CUSTOMER_QUERY.dir),
    page,
    limit,
  };
}

/** Serialises a query to URL params, omitting defaults so links stay short. */
export function customerQueryToParams(query: Partial<CustomerListQuery>): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of Object.keys(DEFAULT_CUSTOMER_QUERY) as (keyof CustomerListQuery)[]) {
    const value = query[key];
    if (value === undefined || value === "" || value === DEFAULT_CUSTOMER_QUERY[key]) continue;
    params.set(key, String(value));
  }
  return params;
}

/** Only the filter part of a query (what a saved view stores). */
export function pickCustomerFilters(query: Partial<CustomerListQuery>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of CUSTOMER_FILTER_KEYS) {
    const value = query[key];
    if (value) out[key] = value;
  }
  return out;
}

export function parseCustomerColumns(raw: unknown): CustomerColumn[] {
  if (!Array.isArray(raw)) return DEFAULT_CUSTOMER_COLUMNS;
  const seen = new Set<CustomerColumn>();
  for (const value of raw) {
    if (typeof value === "string" && (CUSTOMER_COLUMNS as readonly string[]).includes(value)) {
      seen.add(value as CustomerColumn);
    }
  }
  for (const locked of LOCKED_CUSTOMER_COLUMNS) seen.add(locked);
  // Keep the canonical order so the table never reorders when toggling.
  return CUSTOMER_COLUMNS.filter((column) => seen.has(column));
}

/** `sort:dir` string stored in saved views. */
export function parseCustomerSortToken(token: string | null | undefined): Pick<CustomerListQuery, "sort" | "dir"> {
  const [sort, dir] = (token ?? "").split(":");
  return {
    sort: oneOf(sort ?? null, CUSTOMER_SORTS, DEFAULT_CUSTOMER_QUERY.sort),
    dir: oneOf(dir ?? null, ["asc", "desc"], DEFAULT_CUSTOMER_QUERY.dir),
  };
}

/** Escapes PostgREST filter syntax in a user string so it can be used inside `ilike`. */
export function escapeIlike(value: string): string {
  return value.replace(/[\\%_,()]/g, (c) => `\\${c}`);
}

/**
 * Search terms derived from the free text: name match (legal/trade name), a normalised tax id when
 * the text contains digits, and an e-mail when it looks like one. Pure helper so it is unit-testable.
 */
export function customerSearchTerms(q: string): { name: string; taxId: string | null; email: string | null } {
  const name = q.trim();
  const email = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(name) ? name.toLowerCase() : null;
  const alnum = alnumUpper(name);
  const taxId = !email && /\d/.test(name) && alnum.length >= 3 ? alnum : null;
  return { name, taxId, email };
}

/** Minimal supabase-js query builder surface used by `applyCustomerListFilters` (makes it testable). */
export type CustomerFilterBuilder<T> = {
  eq: (column: string, value: string) => T;
  is: (column: string, value: null) => T;
  not: (column: string, operator: string, value: string | null) => T;
  gte: (column: string, value: string) => T;
  lt: (column: string, value: string) => T;
  or: (filters: string) => T;
  in: (column: string, values: string[]) => T;
  order: (column: string, options: { ascending: boolean }) => T;
  range: (from: number, to: number) => T;
};

/** Applies every scalar filter, sort and pagination to a `customer_companies` query. */
export function applyCustomerListFilters<T extends CustomerFilterBuilder<T>>(
  builder: T,
  query: CustomerListQuery,
  extra: { matchIds?: string[] | null; restrictIds?: string[] | null; excludeIds?: string[] | null } = {}
): T {
  const NONE = "00000000-0000-0000-0000-000000000000";
  let b = builder;
  // Companies must be in this set (e.g. "has open orders"); an empty set yields an empty page.
  if (extra.restrictIds) b = b.in("id", extra.restrictIds.length > 0 ? extra.restrictIds : [NONE]);
  if (query.country) b = b.eq("country_code", query.country);
  if (query.type) b = b.eq("account_type", query.type);
  if (query.status) b = b.eq("status", query.status);
  if (query.completeness === "complete") b = b.not("completed_at", "is", null);
  if (query.completeness === "incomplete") b = b.is("completed_at", null);
  if (query.from) b = b.gte("created_at", `${query.from}T00:00:00.000Z`);
  if (query.to) b = b.lt("created_at", nextDay(query.to));

  if (query.q) {
    const terms = customerSearchTerms(query.q);
    const clauses: string[] = [];
    if (terms.name && !terms.email) {
      const like = `%${escapeIlike(terms.name)}%`;
      clauses.push(`legal_name.ilike.${like}`, `trade_name.ilike.${like}`);
    }
    if (terms.taxId) clauses.push(`tax_id.ilike.%${escapeIlike(terms.taxId)}%`);
    if (extra.matchIds && extra.matchIds.length > 0) {
      clauses.push(`id.in.(${extra.matchIds.join(",")})`);
    }
    // Nothing can match (e.g. e-mail search without hits): force an empty page.
    b = clauses.length > 0 ? b.or(clauses.join(",")) : b.in("id", [NONE]);
  }
  if (extra.excludeIds && extra.excludeIds.length > 0) {
    b = b.not("id", "in", `(${extra.excludeIds.join(",")})`);
  }

  const from = (query.page - 1) * query.limit;
  return b
    .order(CUSTOMER_SORT_COLUMN[query.sort], { ascending: query.dir === "asc" })
    .order("id", { ascending: true })
    .range(from, from + query.limit - 1);
}

export function nextDay(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString();
}
