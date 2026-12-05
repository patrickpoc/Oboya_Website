import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import { productHasPendingChanges } from "@/lib/cms/bulk-update/diff";
import { displayProductName } from "@/lib/cms/bulk-update/search-products";
import type {
  BulkApplyResult,
  BulkWorkspaceRow,
} from "@/lib/cms/bulk-update/types";
import { validateColorVariants } from "@/lib/shop/color-variants";
import { DEFER_REVALIDATE_HEADER } from "@/lib/cms/revalidate-headers";
import { BULK_APPLY_GAP_MS, sleep } from "@/lib/cms/bulk-apply-pace";
import { readPendingApprovals } from "@/lib/cms/approvals/client";

const QUIET_HEADER = "x-admin-quiet";

export type SequentialApplyProgress = {
  index: number;
  total: number;
  current?: BulkWorkspaceRow;
  lastResult?: BulkApplyResult;
};

/**
 * Bulk rows are loaded with `fields=list`, which blanks the long description, so an
 * unchanged description is omitted (the server keeps the stored value). When some locales
 * were edited, only those are sent; the server merges them per locale.
 */
export function toBulkWritePayload(
  product: CmsProduct,
  original?: CmsProduct
): Omit<CmsProduct, "description"> & { description?: CmsProduct["description"] } {
  const payload: Partial<CmsProduct> = { ...product };
  const edited = Object.fromEntries(
    Object.entries(original ? (product.description ?? {}) : {}).filter(
      ([locale, value]) =>
        (value ?? "") !== (original?.description?.[locale as keyof CmsProduct["description"]] ?? "")
    )
  ) as CmsProduct["description"];
  if (Object.keys(edited).length > 0) payload.description = edited;
  else delete payload.description;
  return payload as Omit<CmsProduct, "description">;
}

async function revalidateShopOnce() {
  try {
    await fetch("/api/cms/products/revalidate", {
      method: "POST",
      headers: { [QUIET_HEADER]: "1" },
    });
  } catch {
    // Best-effort; saves already persisted.
  }
}

/**
 * Sequentially PUT each unique productId that has pending changes.
 * Parent + color child rows share one document — one PUT per group.
 * Paces requests with a gap to avoid overloading the admin/API.
 * Defers shop revalidation until the batch finishes.
 */
export async function applyBulkUpdatesSequentially(params: {
  rows: BulkWorkspaceRow[];
  onProgress?: (progress: SequentialApplyProgress) => void;
  gapMs?: number;
}): Promise<BulkApplyResult[]> {
  const { rows, onProgress } = params;
  const gapMs = params.gapMs ?? BULK_APPLY_GAP_MS;
  const byProduct = new Map<string, BulkWorkspaceRow[]>();
  for (const row of rows) {
    const list = byProduct.get(row.productId) ?? [];
    list.push(row);
    byProduct.set(row.productId, list);
  }

  const groups = Array.from(byProduct.entries()).map(([, groupRows]) => {
    const parent = groupRows.find((row) => row.kind === "parent") ?? groupRows[0]!;
    return { parent, groupRows };
  });

  const results: BulkApplyResult[] = [];
  const withChanges = groups.filter(({ parent }) =>
    productHasPendingChanges(parent.original, parent.pending)
  );

  for (const { parent } of groups) {
    if (productHasPendingChanges(parent.original, parent.pending)) continue;
    results.push({
      productId: parent.productId,
      sku: parent.pending.sku,
      name: displayProductName(parent.pending),
      status: "SKIPPED",
    });
  }

  let wroteAny = false;

  for (let index = 0; index < withChanges.length; index += 1) {
    const { parent } = withChanges[index];
    onProgress?.({
      index: index + 1,
      total: withChanges.length,
      current: parent,
    });

    const variantError = validateColorVariants(parent.pending.colorVariants, {
      defaultColor: parent.pending.defaultColor,
      defaultColorName: parent.pending.defaultColorName,
      defaultSwatchLabel: parent.pending.defaultSwatchLabel,
    });
    if (variantError && (parent.pending.colorVariants?.length ?? 0) > 0) {
      const result: BulkApplyResult = {
        productId: parent.productId,
        sku: parent.pending.sku,
        name: displayProductName(parent.pending),
        status: "FAILED",
        error: variantError,
        field: "colorVariants",
        suggestedAction: "Fix color variant data and try again.",
      };
      results.push(result);
      onProgress?.({
        index: index + 1,
        total: withChanges.length,
        current: parent,
        lastResult: result,
      });
      if (index < withChanges.length - 1) await sleep(gapMs);
      continue;
    }

    const body = toBulkWritePayload(parent.pending, parent.original);

    try {
      const response = await fetch(`/api/cms/products/${parent.productId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          [DEFER_REVALIDATE_HEADER]: "1",
          [QUIET_HEADER]: "1",
        },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as
          | { error?: string }
          | null;
        const result: BulkApplyResult = {
          productId: parent.productId,
          sku: parent.pending.sku,
          name: displayProductName(parent.pending),
          status: "FAILED",
          error: payload?.error || `HTTP ${response.status}`,
          suggestedAction: "Fix the product data and try again.",
        };
        results.push(result);
        onProgress?.({
          index: index + 1,
          total: withChanges.length,
          current: parent,
          lastResult: result,
        });
        if (index < withChanges.length - 1) await sleep(gapMs);
        continue;
      }

      const pendingApproval = readPendingApprovals(
        await response.json().catch(() => null)
      ).length > 0;
      if (response.status !== 202) wroteAny = true;
      const result: BulkApplyResult = {
        productId: parent.productId,
        sku: parent.pending.sku,
        name: displayProductName(parent.pending),
        status: "SUCCESS",
        ...(pendingApproval ? { pendingApproval } : {}),
      };
      results.push(result);
      onProgress?.({
        index: index + 1,
        total: withChanges.length,
        current: parent,
        lastResult: result,
      });
    } catch (error) {
      const result: BulkApplyResult = {
        productId: parent.productId,
        sku: parent.pending.sku,
        name: displayProductName(parent.pending),
        status: "FAILED",
        error: error instanceof Error ? error.message : "Network error",
        suggestedAction: "Check your connection and retry failed products.",
      };
      results.push(result);
      onProgress?.({
        index: index + 1,
        total: withChanges.length,
        current: parent,
        lastResult: result,
      });
    }

    if (index < withChanges.length - 1) await sleep(gapMs);
  }

  if (wroteAny) {
    await revalidateShopOnce();
  }

  return results;
}
