import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  OPTIONAL_COLUMN_RETRIES,
  disableMissingOptionalColumn,
  parseArray,
  parseObject,
  withoutDisabledColumns,
} from "@/lib/cms/server/products/row.server";
import { productCategoryIds, productSubcategoryIds } from "@/lib/shop/product-taxonomy";
import { normalizeColorVariants } from "@/lib/shop/color-variants";

export const CATALOG_EXPORT_COLUMNS =
  "id,sku,status,deleted_at,updated_at,name,short_description,brand_id,category_id,subcategory_id,category_ids,subcategory_ids,sale_mode,moq,prices,enabled_countries,availability,stock_status,stock_quantity,unlimited_stock,color_variants,tags,images";

export const DEFAULT_LIMIT = 100;
export const MAX_LIMIT = 200;

const TS_RE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2})?)$/;
const ID_FORBIDDEN_RE = /["\\,()\u0000-\u001f\u007f]/;

export type CatalogCursor = { u: string; i: string };

export function encodeCursor(c: CatalogCursor): string {
  return Buffer.from(JSON.stringify({ v: 1, u: c.u, i: c.i })).toString("base64url");
}

/** Returns null for anything that is not a well-formed cursor. */
export function decodeCursor(raw: string): CatalogCursor | null {
  if (!raw || raw.length > 700 || !/^[A-Za-z0-9_-]+$/.test(raw)) return null;
  const buf = Buffer.from(raw, "base64url");
  if (buf.length > 512) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(buf.toString("utf8"));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const { v, u, i } = parsed as Record<string, unknown>;
  if (v !== 1 || typeof u !== "string" || typeof i !== "string") return null;
  if (!TS_RE.test(u)) return null;
  if (i.length < 1 || i.length > 200 || ID_FORBIDDEN_RE.test(i)) return null;
  return { u, i };
}

/** Absent -> 100, integer 1..200 -> value, anything else (or repeated) -> null. */
export function parseLimit(values: string[]): number | null {
  if (values.length === 0) return DEFAULT_LIMIT;
  if (values.length > 1 || !/^\d{1,3}$/.test(values[0])) return null;
  const n = Number(values[0]);
  return n >= 1 && n <= MAX_LIMIT ? n : null;
}

type Locales = { en: string; "pt-BR": string; es: string; "zh-CN": string };
const LOCALES = ["en", "pt-BR", "es", "zh-CN"] as const;
function localized(value: unknown): Locales {
  const src = parseObject<Record<string, unknown>>(value, {});
  const out: Locales = { en: "", "pt-BR": "", es: "", "zh-CN": "" };
  for (const l of LOCALES) if (typeof src[l] === "string") out[l] = src[l] as string;
  return out;
}

export type CatalogItem = ReturnType<typeof rowToCatalogItem>;

export function rowToCatalogItem(row: Record<string, unknown>, origin: string) {
  const moq = Number(row.moq);
  const firstImage = parseArray<unknown>(row.images).find(
    (v): v is string => typeof v === "string" && v.trim() !== ""
  );
  let imageUrl: string | null = null;
  if (firstImage) {
    try {
      imageUrl = new URL(firstImage, origin).href;
    } catch {
      imageUrl = null;
    }
  }
  return {
    id: String(row.id),
    sku: typeof row.sku === "string" ? row.sku : "",
    status: typeof row.status === "string" && row.status ? row.status : "draft",
    deletedAt: (row.deleted_at as string | null) ?? null,
    updatedAt: String(row.updated_at),
    name: localized(row.name),
    shortDescription: localized(row.short_description),
    brandId: typeof row.brand_id === "string" && row.brand_id ? row.brand_id : null,
    categoryId: typeof row.category_id === "string" ? row.category_id : "",
    subcategoryId: typeof row.subcategory_id === "string" ? row.subcategory_id : "",
    categoryIds: productCategoryIds({ categoryId: row.category_id as string, categoryIds: row.category_ids as string[] }),
    subcategoryIds: productSubcategoryIds({
      subcategoryId: row.subcategory_id as string,
      subcategoryIds: row.subcategory_ids as string[],
    }),
    saleMode: row.sale_mode === "quote" ? ("quote" as const) : ("stock" as const),
    moq: Number.isFinite(moq) && moq >= 1 ? Math.floor(moq) : 1,
    prices: parseObject<Record<string, number>>(row.prices, {}),
    enabledCountries: parseObject<Record<string, boolean>>(row.enabled_countries, {}),
    availability: parseObject<Record<string, boolean>>(row.availability, {}),
    stockStatus: typeof row.stock_status === "string" && row.stock_status ? row.stock_status : "in_stock",
    stockQuantity: typeof row.stock_quantity === "number" ? row.stock_quantity : null,
    unlimitedStock: typeof row.unlimited_stock === "boolean" ? row.unlimited_stock : true,
    colorVariants: normalizeColorVariants(row.color_variants).map((v) => ({ id: v.id, name: v.nameI18n })),
    tags: parseArray<unknown>(row.tags).filter((t): t is string => typeof t === "string"),
    imageUrl,
  };
}

/** Keyset page over (updated_at, id) ASC; drafts and soft-deleted rows included. Null on database error. */
export async function fetchCatalogPage(
  client: SupabaseClient,
  input: { cursor: CatalogCursor | null; limit: number },
  origin: string
): Promise<{ items: CatalogItem[]; nextCursor: string | null } | null> {
  let rows: Array<Record<string, unknown>> | null = null;
  for (let attempt = 0; attempt <= OPTIONAL_COLUMN_RETRIES; attempt++) {
    let query = client
      .from("cms_products")
      .select(withoutDisabledColumns(CATALOG_EXPORT_COLUMNS))
      .order("updated_at", { ascending: true })
      .order("id", { ascending: true })
      .limit(input.limit + 1);
    if (input.cursor) {
      const { u, i } = input.cursor;
      query = query
        .gte("updated_at", u)
        .or(`updated_at.gt."${u}",and(updated_at.eq."${u}",id.gt."${i}")`);
    }
    const { data, error } = await query;
    if (!error) {
      rows = (data ?? []) as unknown as Array<Record<string, unknown>>;
      break;
    }
    if (!disableMissingOptionalColumn(error)) {
      console.error("CRM catalog export query failed:", error.code ?? "db_error");
      return null;
    }
  }
  if (!rows) return null;
  const page = rows.slice(0, input.limit);
  const last = page[page.length - 1];
  const nextCursor =
    rows.length > input.limit && last
      ? encodeCursor({ u: String(last.updated_at), i: String(last.id) })
      : null;
  return { items: page.map((r) => rowToCatalogItem(r, origin)), nextCursor };
}
