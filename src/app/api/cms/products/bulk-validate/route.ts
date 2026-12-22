import { NextResponse } from "next/server";
import { z } from "zod";
import { readBoundedJson } from "@/lib/security/public-request";
import { buildRowsFromUpdates, validateBulkUpdate } from "@/lib/cms/bulk-update/validate";
import type {
  BulkUpdateCatalog,
  BulkValidateRequest,
} from "@/lib/cms/bulk-update/types";
import { buildProductRefs } from "@/lib/cms/bulk-update/product-refs";
import { createImportWorkspaceRow } from "@/lib/cms/bulk-import/diff";
import { validateBulkImport } from "@/lib/cms/bulk-import/validate";
import type { ImportCatalog } from "@/lib/cms/bulk-import/types";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import {
  readMarketplaceCurrencies,
  readMarketplaceFilters,
} from "@/lib/cms/server/marketplace-config.server";
import { cmsGuard, cmsGuardAny } from "@/lib/cms/server/require-cms-auth";
import { readProductsStrict } from "@/lib/cms/server/products.server";
import { CmsReadError, readFailureResponse } from "@/lib/cms/server/strict-read";
import { publicApiError } from "@/lib/security/public-error";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type CreateValidateRequest = {
  mode: "create";
  products: CmsProduct[];
};

function isCreateRequest(body: unknown): body is CreateValidateRequest {
  return (
    typeof body === "object" &&
    body !== null &&
    (body as CreateValidateRequest).mode === "create" &&
    Array.isArray((body as CreateValidateRequest).products)
  );
}

const bodySchema = z.object({
  mode: z.string().max(20).optional(),
  products: z.array(z.record(z.string(), z.unknown())).max(5000).optional(),
  updates: z.array(z.record(z.string(), z.unknown())).max(5000).optional(),
});

export async function POST(request: Request) {
  try {
    // Guard before reading the body; the exact action is re-checked once the mode is known.
    const early = await cmsGuardAny([
      { module: "marketplace", action: "edit" },
      { module: "marketplace", action: "create" },
    ]);
    if ("response" in early) return early.response;

    const raw = await readBoundedJson(request, 16 * 1024 * 1024);
    if (!raw.ok) return NextResponse.json({ error: "Invalid request" }, { status: raw.status });
    const parsedBody = bodySchema.safeParse(raw.body);
    if (!parsedBody.success) return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    const body = parsedBody.data as unknown as CreateValidateRequest | BulkValidateRequest;
    const isCreate = isCreateRequest(body);

    const auth = await cmsGuard("marketplace", isCreate ? "create" : "edit");
    if ("response" in auth) return auth.response;

    const products = await readProductsStrict("list");

    const [filters, currencies] = await Promise.all([
      readMarketplaceFilters(),
      // Inactive countries stay valid so existing product flags are preserved.
      readMarketplaceCurrencies({ includeInactive: true }),
    ]);

    const catalogBase: BulkUpdateCatalog = {
      categories: filters.categories,
      countries: currencies.countries,
      filterOptions: filters.filterOptions,
      productRefs: buildProductRefs(products),
    };

    if (isCreate) {
      const catalog: ImportCatalog = {
        ...catalogBase,
        existingIds: new Set(products.map((product) => product.id)),
        existingSkus: new Set(
          products.map((product) => product.sku.toLowerCase()).filter(Boolean)
        ),
      };
      const rows = body.products.map(createImportWorkspaceRow);
      const issues = validateBulkImport(rows, catalog);
      const blockedCount = issues.filter((issue) => issue.status === "blocked").length;
      const warningCount = issues.filter((issue) => issue.status === "warning").length;

      return NextResponse.json({
        issues,
        blockedCount,
        warningCount,
        validFieldChangeCount: Math.max(0, rows.length - blockedCount),
      });
    }

    const updateBody = body as BulkValidateRequest;
    if (!updateBody?.updates || !Array.isArray(updateBody.updates)) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    const productsById = new Map(products.map((product) => [product.id, product]));
    const rows = buildRowsFromUpdates(productsById, updateBody.updates);
    // The client sends no variants, so the stored ones would be checked against new parent
    // fields and block valid repairs/renames. The client check and the write guard cover them.
    const issues = validateBulkUpdate(rows, catalogBase, { skipColorVariantCheck: true });
    const blockedCount = issues.filter((issue) => issue.status === "blocked").length;
    const warningCount = issues.filter((issue) => issue.status === "warning").length;
    const changedFieldCount = rows.reduce(
      (sum, row) => sum + row.changedFields.length,
      0
    );

    return NextResponse.json({
      issues,
      blockedCount,
      warningCount,
      validFieldChangeCount: Math.max(0, changedFieldCount - blockedCount - warningCount),
    });
  } catch (error) {
    if (error instanceof CmsReadError) return readFailureResponse(error);
    return publicApiError(error, "Failed to validate bulk request");
  }
}
