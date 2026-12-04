import "server-only";

import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import type { CmsUser } from "@/lib/cms/types";
import type { BulkItemDiff, ChangeRequest } from "@/lib/cms/approvals/types";
import { diffJson } from "@/lib/cms/approvals/diff";
import { displayProductName } from "@/lib/cms/bulk-update/search-products";
import { readProductByIdStrict } from "@/lib/cms/server/products.server";
import { submitChangeRequest } from "@/lib/cms/server/approvals.server";
import { assertProductWriteValid } from "@/lib/cms/server/product-validation.server";
import {
  assertVariantChangesValid,
  mergeProductUpdate,
} from "@/lib/cms/server/product-writes.server";

export async function submitBulkUpdateRequest(
  user: CmsUser,
  products: CmsProduct[]
): Promise<ChangeRequest> {
  const snapshots: Record<string, CmsProduct | null> = {};
  const items: BulkItemDiff[] = [];
  const changed: CmsProduct[] = [];

  const prepared: Array<{ current: CmsProduct | null; product: CmsProduct }> = [];
  for (const incoming of products) {
    const current = (await readProductByIdStrict(incoming.id)) ?? null;
    const merged = mergeProductUpdate(incoming, current);
    // Throws ProductValidationError (HTTP 400) before anything is held for approval.
    prepared.push({ current, product: await assertProductWriteValid(merged, current) });
  }
  // Throws VariantValidationError (HTTP 400) before anything is held for approval.
  await assertVariantChangesValid(
    prepared.map(({ current, product }) => ({ incoming: product, previous: current }))
  );

  for (const { current, product } of prepared) {
    const changes = diffJson(current, product, "", [], 60);
    if (current && changes.length === 0) continue;
    snapshots[product.id] = current;
    changed.push(product);
    items.push({
      productId: product.id,
      sku: product.sku,
      name: displayProductName(product),
      changes,
    });
  }

  const totalChanges = items.reduce((sum, i) => sum + i.changes.length, 0);
  const preview = items
    .slice(0, 3)
    .map((i) => i.sku || i.productId)
    .join(", ");

  return submitChangeRequest({
    user,
    changeType: "marketplace.bulk_update",
    entityId: `batch-${Date.now()}`,
    entityLabel: `${items.length} products`,
    action: "bulk",
    payload: { products: changed },
    snapshot: snapshots,
    diff: { entries: [], items },
    summary: `${items.length} products, ${totalChanges} field changes${
      preview ? ` (${preview}${items.length > 3 ? ", …" : ""})` : ""
    }`,
  });
}
