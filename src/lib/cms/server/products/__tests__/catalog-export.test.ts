import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  decodeCursor,
  encodeCursor,
  fetchCatalogPage,
  parseLimit,
  rowToCatalogItem,
} from "../catalog-export.server";
import { resetOptionalColumnsForTests } from "../row.server";

type Row = Record<string, unknown> & { id: string; updated_at: string };
let rows: Row[] = [];
const calls: string[] = [];
let failWith: { code?: string; message?: string } | null = null;

// NOTE: this fake compares timestamps as strings; Postgres compares by time. Fixtures use a uniform format
// (except the one trailing-zero-free row) so both orders agree.
const unq = (s: string) => s.replace(/^"|"$/g, "");
/** Minimal `or(updated_at.gt."X",and(updated_at.eq."X",id.gt."Y"))` parser. */
function parseOr(expr: string) {
  const m = /^updated_at\.gt\."([^"]*)",and\(updated_at\.eq\."([^"]*)",id\.gt\."([^"]*)"\)$/.exec(expr);
  if (!m) throw new Error(`unsupported or: ${expr}`);
  return (r: Row) => r.updated_at > m[1] || (r.updated_at === m[2] && r.id > m[3]);
}

function makeQuery() {
  const preds: Array<(r: Row) => boolean> = [];
  let max = Infinity;
  const q: Record<string, unknown> = {};
  q.select = () => q;
  q.order = (col: string) => {
    calls.push(`order:${col}`);
    return q;
  };
  q.limit = (n: number) => ((max = n), q);
  q.gte = (col: string, v: string) => (preds.push((r) => (r[col] as string) >= unq(v)), q);
  q.or = (expr: string) => (preds.push(parseOr(expr)), q);
  q.eq = () => (calls.push("eq"), q);
  q.is = () => (calls.push("is"), q);
  q.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => {
    if (failWith) return Promise.resolve({ data: null, error: failWith }).then(res, rej);
    const sorted = rows
      .filter((r) => preds.every((p) => p(r)))
      .sort((a, b) => (a.updated_at === b.updated_at ? (a.id < b.id ? -1 : 1) : a.updated_at < b.updated_at ? -1 : 1));
    return Promise.resolve({ data: sorted.slice(0, max), error: null }).then(res, rej);
  };
  return q;
}
const client = { from: () => makeQuery() } as never;
const ORIGIN = "https://site.test";

function buildRows(): Row[] {
  const out: Row[] = [];
  for (let n = 0; n < 250; n++) {
    let updated_at = `2026-11-${String(1 + (n % 20)).padStart(2, "0")}T10:00:00.${String(n).padStart(6, "0")}+00:00`;
    if (n < 120) updated_at = "2026-11-30T12:00:00.123456+00:00";
    else if (n < 140) updated_at = "2026-11-30T12:00:00.123400+00:00";
    if (n === 249) updated_at = "2026-11-30T12:00:00.1234+00:00";
    out.push({
      id: `p_${String(n).padStart(3, "0")}.x:${n}`,
      updated_at,
      status: n % 3 === 0 ? "draft" : "published",
      deleted_at: n % 7 === 0 ? "2026-11-29T00:00:00+00:00" : null,
    });
  }
  return out;
}

async function walk(limit: number) {
  const seen: Row[] = [];
  let cursor: string | null = null;
  for (let guard = 0; guard < 1000; guard++) {
    const page = await fetchCatalogPage(client, { cursor: cursor ? decodeCursor(cursor) : null, limit }, ORIGIN);
    if (!page) throw new Error("page failed");
    for (const it of page.items) seen.push(rows.find((r) => r.id === it.id)!);
    cursor = page.nextCursor;
    if (!cursor) return seen;
  }
  throw new Error("no end");
}

beforeEach(() => {
  rows = buildRows();
  calls.length = 0;
  failWith = null;
  resetOptionalColumnsForTests();
});

describe("cursor and limit", () => {
  it("round-trips the exact string", () => {
    const c = { u: "2026-11-30T12:00:00.123456+00:00", i: "a-b_c.d:e" };
    expect(decodeCursor(encodeCursor(c))).toEqual(c);
  });
  const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  it("rejects malformed cursors", () => {
    const ok = { v: 1, u: "2026-11-30T12:00:00.123456+00:00", i: "x" };
    expect(decodeCursor("not base64!")).toBeNull();
    expect(decodeCursor(Buffer.from("{nope").toString("base64url"))).toBeNull();
    expect(decodeCursor(enc({ ...ok, v: 2 }))).toBeNull();
    expect(decodeCursor(enc({ ...ok, u: "yesterday" }))).toBeNull();
    for (const i of ['a"b', "a,b", "a)b", "", "a\\b"]) expect(decodeCursor(enc({ ...ok, i }))).toBeNull();
    expect(decodeCursor(enc({ ...ok, i: "x".repeat(201) }))).toBeNull();
  });
  it("parses limit", () => {
    expect(parseLimit([])).toBe(100);
    expect(parseLimit(["1"])).toBe(1);
    expect(parseLimit(["200"])).toBe(200);
    for (const bad of ["0", "201", "-1", "abc", "1.5", ""]) expect(parseLimit([bad])).toBeNull();
    expect(parseLimit(["1", "2"])).toBeNull();
  });
});

describe("fetchCatalogPage", () => {
  it.each([1, 7, 100, 200])("pages all rows with ties, no skips or dupes (limit %i)", async (limit) => {
    const seen = await walk(limit);
    expect(seen.map((r) => r.id)).toEqual(
      [...rows]
        .sort((a, b) => (a.updated_at === b.updated_at ? (a.id < b.id ? -1 : 1) : a.updated_at < b.updated_at ? -1 : 1))
        .map((r) => r.id)
    );
    expect(new Set(seen.map((r) => r.id)).size).toBe(250);
  });

  it("includes drafts and deleted rows, and never filters on them", async () => {
    const seen = await walk(200);
    expect(seen.some((r) => r.status === "draft")).toBe(true);
    expect(seen.some((r) => r.deleted_at)).toBe(true);
    expect(calls).not.toContain("eq");
    expect(calls).not.toContain("is");
  });

  it("cursor u equals the last row updated_at byte for byte", async () => {
    const page = await fetchCatalogPage(client, { cursor: null, limit: 5 }, ORIGIN);
    const last = page!.items[4];
    expect(decodeCursor(page!.nextCursor!)).toEqual({ u: last.updatedAt, i: last.id });
    expect(last.updatedAt).toMatch(/\.\d{6}\+00:00$/);
  });

  it("re-delivers an edited row and nothing else; end cursor gives empty page", async () => {
    const first = await fetchCatalogPage(client, { cursor: null, limit: 10 }, ORIGIN);
    const readIds = first!.items.map((i) => i.id);
    rows.find((r) => r.id === readIds[0])!.updated_at = "2027-01-01T00:00:00.000001+00:00";
    const seen = new Set(readIds);
    let cursor = first!.nextCursor;
    const again: string[] = [];
    while (cursor) {
      const p = await fetchCatalogPage(client, { cursor: decodeCursor(cursor), limit: 50 }, ORIGIN);
      p!.items.forEach((i) => again.push(i.id));
      cursor = p!.nextCursor;
    }
    expect(again.filter((id) => seen.has(id))).toEqual([readIds[0]]);
    const end = await fetchCatalogPage(
      client,
      { cursor: { u: "2999-01-01T00:00:00+00:00", i: "zzz" }, limit: 10 },
      ORIGIN
    );
    expect(end).toEqual({ items: [], nextCursor: null });
  });

  it("returns null on database error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    failWith = { code: "XX000", message: "boom" };
    expect(await fetchCatalogPage(client, { cursor: null, limit: 5 }, ORIGIN)).toBeNull();
  });
});

describe("rowToCatalogItem", () => {
  const base = {
    id: "p1",
    sku: "S",
    status: "draft",
    deleted_at: null,
    updated_at: "2026-11-30T12:00:00.123456+00:00",
    brand_id: "",
    images: ["/assets/x.webp"],
    color_variants: [
      { id: "b", name: "B", sortOrder: 2 },
      { id: "a", name: "A", nameI18n: { "pt-BR": "Aa" }, sortOrder: 1 },
    ],
    description: "secret",
    seo: {},
    documents: [],
    boost: 5,
    purge_at: "x",
  };
  it("exposes taxonomy lists, falling back to the single fields", () => {
    const multi = rowToCatalogItem({ ...base, category_id: "a", category_ids: ["a", "b"], subcategory_ids: ["x", "y"] }, ORIGIN);
    expect(multi.categoryIds).toEqual(["a", "b"]);
    expect(multi.subcategoryIds).toEqual(["x", "y"]);
    const legacy = rowToCatalogItem({ ...base, category_id: "a", subcategory_id: "x" }, ORIGIN);
    expect(legacy.categoryIds).toEqual(["a"]);
    expect(legacy.subcategoryIds).toEqual(["x"]);
  });

  it("has exactly the contract keys", () => {
    const item = rowToCatalogItem(base, ORIGIN);
    expect(Object.keys(item).sort()).toEqual(
      [
        "id", "sku", "status", "deletedAt", "updatedAt", "name", "shortDescription", "brandId", "categoryId",
        "subcategoryId", "categoryIds", "subcategoryIds", "saleMode", "moq", "prices", "enabledCountries", "availability", "stockStatus",
        "stockQuantity", "unlimitedStock", "colorVariants", "tags", "imageUrl",
      ].sort()
    );
    expect(item.updatedAt).toBe(base.updated_at);
    expect(item.brandId).toBeNull();
    expect(item.imageUrl).toBe("https://site.test/assets/x.webp");
    expect(item.colorVariants.map((v) => v.id)).toEqual(["a", "b"]);
    expect(item.colorVariants[0]!.name).toEqual({ en: "A", "pt-BR": "Aa", es: "", "zh-CN": "" });
    expect(item.colorVariants[1]!.name?.en).toBe("B");
  });
  it("keeps legacy brand, absolute urls; null without images", () => {
    expect(rowToCatalogItem({ ...base, brand_id: "old" }, ORIGIN).brandId).toBe("old");
    expect(rowToCatalogItem({ ...base, images: ["https://cdn.x/a.png"] }, ORIGIN).imageUrl).toBe("https://cdn.x/a.png");
    expect(rowToCatalogItem({ ...base, images: [] }, ORIGIN).imageUrl).toBeNull();
    expect(rowToCatalogItem({ ...base, images: ["", "/b.png"] }, ORIGIN).imageUrl).toBe("https://site.test/b.png");
  });
});
