import { describe, expect, it } from "vitest";
import {
  applyCustomerListFilters,
  customerQueryToParams,
  customerSearchTerms,
  DEFAULT_CUSTOMER_QUERY,
  escapeIlike,
  parseCustomerColumns,
  parseCustomerListQuery,
  parseCustomerSortToken,
  pickCustomerFilters,
} from "@/lib/cms/customers/list-query";

type Call = [string, ...unknown[]];

/** Records every builder call so the SQL shape can be asserted without a database. */
function fakeBuilder() {
  const calls: Call[] = [];
  const b = {
    calls,
    eq: (c: string, v: string) => (calls.push(["eq", c, v]), b),
    is: (c: string, v: null) => (calls.push(["is", c, v]), b),
    not: (c: string, op: string, v: string | null) => (calls.push(["not", c, op, v]), b),
    gte: (c: string, v: string) => (calls.push(["gte", c, v]), b),
    lt: (c: string, v: string) => (calls.push(["lt", c, v]), b),
    or: (f: string) => (calls.push(["or", f]), b),
    in: (c: string, v: string[]) => (calls.push(["in", c, v]), b),
    order: (c: string, o: { ascending: boolean }) => (calls.push(["order", c, o.ascending]), b),
    range: (from: number, to: number) => (calls.push(["range", from, to]), b),
  };
  return b;
}

describe("parseCustomerListQuery", () => {
  it("falls back to defaults for missing or invalid values", () => {
    const q = parseCustomerListQuery(new URLSearchParams("type=robot&status=nope&sort=hack&dir=sideways&page=-3&limit=7&country=brazil&from=2026-99-99"));
    expect(q).toEqual({ ...DEFAULT_CUSTOMER_QUERY, page: 1 });
  });
  it("accepts valid values and clamps page/limit/search", () => {
    const q = parseCustomerListQuery({
      q: ` ${"x".repeat(200)} `, country: "br", type: "individual", status: "blocked", completeness: "incomplete",
      hasOrders: "open", from: "2026-01-01", to: "2026-02-01", sort: "name", dir: "asc", page: "3", limit: "100",
    });
    expect(q).toMatchObject({ country: "BR", type: "individual", status: "blocked", completeness: "incomplete", hasOrders: "open", sort: "name", dir: "asc", page: 3, limit: 100 });
    expect(q.q).toHaveLength(120);
    expect(parseCustomerListQuery({ page: "99999999" }).page).toBe(10_000);
  });
  it("round-trips through URL params without defaults", () => {
    const params = customerQueryToParams({ ...DEFAULT_CUSTOMER_QUERY, country: "DE", page: 2 });
    expect(params.toString()).toBe("country=DE&page=2");
    expect(pickCustomerFilters({ country: "DE", page: 2, sort: "name", q: "" } as never)).toEqual({ country: "DE" });
  });
});

describe("columns and sort tokens", () => {
  it("keeps the canonical order, drops unknown columns and always includes the customer column", () => {
    expect(parseCustomerColumns(["status", "bogus", "country"])).toEqual(["customer", "country", "status"]);
    expect(parseCustomerColumns("nope")).toEqual(parseCustomerColumns(undefined));
  });
  it("parses sort tokens defensively", () => {
    expect(parseCustomerSortToken("name:asc")).toEqual({ sort: "name", dir: "asc" });
    expect(parseCustomerSortToken("drop table:asc")).toEqual({ sort: "lastActivity", dir: "asc" });
    expect(parseCustomerSortToken(null)).toEqual({ sort: "lastActivity", dir: "desc" });
  });
});

describe("customerSearchTerms / escapeIlike", () => {
  it("detects e-mails, tax ids and names", () => {
    expect(customerSearchTerms("Maria@Example.com")).toEqual({ name: "Maria@Example.com", taxId: null, email: "maria@example.com" });
    expect(customerSearchTerms("12.345.678/0001-90")).toMatchObject({ taxId: "12345678000190", email: null });
    expect(customerSearchTerms("ACME")).toEqual({ name: "ACME", taxId: null, email: null });
  });
  it("escapes PostgREST filter syntax so user input cannot break out of the ilike clause", () => {
    expect(escapeIlike("a,b(c)%_")).toBe("a\\,b\\(c\\)\\%\\_");
  });
});

describe("applyCustomerListFilters", () => {
  it("applies scalar filters, sort and pagination", () => {
    const b = fakeBuilder();
    applyCustomerListFilters(b, {
      ...DEFAULT_CUSTOMER_QUERY, country: "BR", type: "company", status: "active", completeness: "incomplete",
      from: "2026-01-01", to: "2026-01-31", sort: "name", dir: "asc", page: 3, limit: 25,
    });
    expect(b.calls).toEqual([
      ["eq", "country_code", "BR"],
      ["eq", "account_type", "company"],
      ["eq", "status", "active"],
      ["is", "completed_at", null],
      ["gte", "created_at", "2026-01-01T00:00:00.000Z"],
      ["lt", "created_at", "2026-02-01T00:00:00.000Z"],
      ["order", "legal_name", true],
      ["order", "id", true],
      ["range", 50, 74],
    ]);
  });
  it("searches names and tax ids with an OR clause and merges related ids", () => {
    const b = fakeBuilder();
    applyCustomerListFilters(b, { ...DEFAULT_CUSTOMER_QUERY, q: "acme 123" }, { matchIds: ["11111111-1111-1111-1111-111111111111"] });
    const or = b.calls.find((c) => c[0] === "or")?.[1] as string;
    expect(or).toContain("legal_name.ilike.%acme 123%");
    expect(or).toContain("tax_id.ilike.%ACME123%");
    expect(or).toContain("id.in.(11111111-1111-1111-1111-111111111111)");
  });
  it("e-mail search without related hits yields an impossible id filter instead of all rows", () => {
    const b = fakeBuilder();
    applyCustomerListFilters(b, { ...DEFAULT_CUSTOMER_QUERY, q: "x@y.com" }, { matchIds: [] });
    expect(b.calls.find((c) => c[0] === "or")).toBeUndefined();
    expect(b.calls.find((c) => c[0] === "in")).toEqual(["in", "id", ["00000000-0000-0000-0000-000000000000"]]);
  });
  it("restricts or excludes by order presence", () => {
    const b = fakeBuilder();
    applyCustomerListFilters(b, { ...DEFAULT_CUSTOMER_QUERY, hasOrders: "open" }, { restrictIds: ["a"] });
    expect(b.calls[0]).toEqual(["in", "id", ["a"]]);
    const c = fakeBuilder();
    applyCustomerListFilters(c, { ...DEFAULT_CUSTOMER_QUERY, hasOrders: "none" }, { excludeIds: ["a", "b"] });
    expect(c.calls[0]).toEqual(["not", "id", "in", "(a,b)"]);
    const d = fakeBuilder();
    applyCustomerListFilters(d, { ...DEFAULT_CUSTOMER_QUERY, hasOrders: "open" }, { restrictIds: [] });
    expect(d.calls[0]).toEqual(["in", "id", ["00000000-0000-0000-0000-000000000000"]]);
  });
});
