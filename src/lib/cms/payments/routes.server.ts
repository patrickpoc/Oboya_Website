import "server-only";

import { createServiceClient } from "@/lib/supabase/admin";
import { readProducts } from "@/lib/cms/server/products.server";
import { buildSkuIndex } from "@/lib/cms/admin-sku-lookup";
import { GatewayError } from "./gateways.server";
import { resolveRouteValue, type CatalogHit, type RouteInput } from "./validation";

type Row = Record<string, unknown>;

export type SkuRouteRow = {
  id: string;
  accountId: string;
  matchType: "sku" | "product" | "variant";
  matchValue: string;
  priority: number;
  notes: string | null;
  label: string | null;
  createdAt: string;
};

async function loadCatalog() {
  const products = await readProducts({ includeDeleted: false, fields: "list", skipPurge: true, source: "cms/payments/routes" });
  const bySku = new Map<string, CatalogHit>();
  for (const [key, hit] of buildSkuIndex(products)) bySku.set(key, { productId: hit.product.id, variantId: hit.variantId, sku: hit.matchedSku });
  const names = new Map(products.map((p) => [p.id, p.name?.en ?? ""]));
  return { bySku, productIds: new Set(products.map((p) => p.id)), names };
}

export async function listSkuRouteRows(): Promise<SkuRouteRow[]> {
  const { data, error } = await createServiceClient()
    .from("payment_sku_routes").select("*").order("created_at", { ascending: false }).limit(5000);
  if (error) throw new Error(`routes: ${error.message}`);
  let catalog: Awaited<ReturnType<typeof loadCatalog>> | null = null;
  try { catalog = await loadCatalog(); } catch { /* labels are best effort */ }
  return ((data ?? []) as Row[]).map((row) => {
    const type = row.match_type as SkuRouteRow["matchType"];
    const value = String(row.match_value);
    const productId = type === "product" ? value : catalog?.bySku.get(value.toLowerCase())?.productId;
    return {
      id: String(row.id),
      accountId: String(row.account_id),
      matchType: type,
      matchValue: value,
      priority: Number(row.priority ?? 0),
      notes: (row.notes as string | null) ?? null,
      label: (productId && catalog?.names.get(productId)) || null,
      createdAt: String(row.created_at),
    };
  });
}

export type SaveRoutesResult = { saved: number; rejected: Array<{ value: string; reason: string }> };

/** Validates every value against the live catalogue; valid ones are upserted (re-pointing an existing rule). */
export async function saveSkuRoutes(input: RouteInput): Promise<SaveRoutesResult> {
  const db = createServiceClient();
  const { data: account } = await db.from("payment_gateway_accounts").select("id").eq("id", input.accountId).maybeSingle();
  if (!account) throw new GatewayError(404, "Account not found");
  const catalog = await loadCatalog();
  const rows = new Map<string, Row>();
  const rejected: SaveRoutesResult["rejected"] = [];
  for (const value of input.values) {
    const r = resolveRouteValue(input.matchType, value, catalog);
    if (!r.ok) { rejected.push({ value, reason: r.error }); continue; }
    rows.set(`${r.value.matchType}:${r.value.matchValue}`, {
      account_id: input.accountId, match_type: r.value.matchType, match_value: r.value.matchValue,
      priority: input.priority, notes: input.notes,
    });
  }
  if (rows.size > 0) {
    const { error } = await db.from("payment_sku_routes").upsert([...rows.values()], { onConflict: "match_type,match_value" });
    if (error) throw new Error(`routes: ${error.message}`);
  }
  return { saved: rows.size, rejected };
}

export async function deleteSkuRoute(id: string): Promise<{ matchType: string; matchValue: string }> {
  const db = createServiceClient();
  const { data, error } = await db.from("payment_sku_routes").delete().eq("id", id).select("match_type, match_value").maybeSingle();
  if (error) throw new Error(`routes: ${error.message}`);
  if (!data) throw new GatewayError(404, "Not found");
  return { matchType: String(data.match_type), matchValue: String(data.match_value) };
}
