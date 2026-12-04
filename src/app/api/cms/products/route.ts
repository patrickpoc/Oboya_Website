import { NextResponse } from "next/server";
import { invalidBoostResponse, schemaPendingResponse } from "@/lib/cms/server/boost-guard";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import {
  readProducts,
  readProductsPage,
  readProductsStrict,
  readProductSkuIndex,
  type ProductReadFields,
} from "@/lib/cms/server/products.server";
import { projectFields } from "@/lib/cms/server/products/reads.server";
import { cmsGuard } from "@/lib/cms/server/require-cms-auth";
import {
  CmsReadError,
  isEditRead,
  readFailureResponse,
} from "@/lib/cms/server/strict-read";
import {
  assertProductIsNew,
  assertVariantChangesValid,
  createProductWrite,
  ProductExistsError,
  VariantValidationError,
} from "@/lib/cms/server/product-writes.server";
import {
  pendingApprovalResponse,
  stripApprovalMeta,
  submitOrApply,
} from "@/lib/cms/server/approvals.server";
import { diffJson } from "@/lib/cms/approvals/diff";
import { displayProductName } from "@/lib/cms/bulk-update/search-products";
import { publicApiError } from "@/lib/security/public-error";
import { toPublicProduct } from "@/lib/cms/server/public-product";
import { noStoreHeaders } from "@/lib/security/http-cache";
import { validateProductWrite } from "@/lib/cms/server/product-validation.server";
import { shouldDeferRevalidate } from "@/lib/cms/revalidate-site";
import { logCmsPerf } from "@/lib/cms/server/perf-log.server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function parseFields(raw: string | null): ProductReadFields | "skus" {
  if (raw === "table" || raw === "list" || raw === "full" || raw === "skus") {
    return raw;
  }
  return "full";
}

export async function GET(request: Request) {
  const started = Date.now();
  try {
    const url = new URL(request.url);
    const includeDeleted = url.searchParams.get("includeDeleted") === "1";
    const fields = parseFields(url.searchParams.get("fields"));
    const pageRaw = url.searchParams.get("page");
    const wantsPage = pageRaw !== null && pageRaw !== "";

    if (fields === "skus" || includeDeleted || wantsPage) {
      const auth = await cmsGuard("marketplace", "view");
      if ("response" in auth) return auth.response;

      if (fields === "skus") {
        const index = await readProductSkuIndex({
          asAdmin: true,
          source: "api/cms/products?fields=skus",
        });
        const skus: string[] = [];
        for (const row of index) {
          if (row.id) skus.push(row.id.toLowerCase());
          if (row.sku) skus.push(row.sku.toLowerCase());
          for (const child of row.variantSkus) {
            skus.push(child.toLowerCase());
          }
        }
        logCmsPerf("GET /api/cms/products?fields=skus", started, {
          count: skus.length,
          products: index.length,
        });
        return NextResponse.json(
          { skus: Array.from(new Set(skus)) },
          { headers: noStoreHeaders }
        );
      }

      if (wantsPage) {
        const result = await readProductsPage({
          asAdmin: true,
          fields: fields === "full" ? "table" : fields,
          page: Number(pageRaw) || 1,
          limit: Number(url.searchParams.get("limit") || 20) || 20,
          tab:
            (url.searchParams.get("tab") as
              | "active"
              | "archived"
              | "trash"
              | "all"
              | null) || "active",
          q: url.searchParams.get("q") ?? "",
          source: "api/cms/products?page",
        });
        logCmsPerf("GET /api/cms/products?page", started, {
          total: result.total,
          items: result.items.length,
        });
        return NextResponse.json(result, { headers: noStoreHeaders });
      }

      // Guarded above; save baselines must not fall back to seed data.
      const products = isEditRead(request)
        ? (await readProductsStrict(fields)).map((product) =>
            projectFields(product, fields)
          )
        : await readProducts({
            includeDeleted: true,
            asAdmin: true,
            fields,
            skipPurge: true,
            source: "api/cms/products?includeDeleted",
          });
      logCmsPerf("GET /api/cms/products?includeDeleted", started, {
        count: products.length,
        fields,
      });
      return NextResponse.json(products, { headers: noStoreHeaders });
    }

    const products = (
      await readProducts({
        includeDeleted: false,
        fields: fields === "full" ? "list" : fields,
        skipPurge: true,
        source: "api/cms/products",
      })
    )
      .filter((product) => product.status === "published" && !product.deletedAt)
      .map(toPublicProduct);
    logCmsPerf("GET /api/cms/products public", started, {
      count: products.length,
      fields,
    });
    return NextResponse.json(products, { headers: noStoreHeaders });
  } catch (error) {
    if (error instanceof CmsReadError) return readFailureResponse(error);
    return publicApiError(error, "Failed to load products");
  }
}

export async function POST(request: Request) {
  try {
    const auth = await cmsGuard("marketplace", "create");
    if ("response" in auth) return auth.response;

    const raw = stripApprovalMeta((await request.json()) as CmsProduct);
    if (!raw?.id || !raw?.sku) {
      return NextResponse.json({ error: "Product id and SKU are required" }, { status: 400 });
    }
    const checked = await validateProductWrite(raw, null);
    if (checked.error) {
      return NextResponse.json({ error: checked.error, field: checked.field }, { status: 400 });
    }
    const body = checked.product;
    const boostError = invalidBoostResponse([body]);
    if (boostError) return boostError;
    const deferRevalidate = shouldDeferRevalidate(request);
    await assertProductIsNew(body);
    await assertVariantChangesValid([{ incoming: body, previous: null }]);
    const gate = await submitOrApply({
      user: auth.user,
      changeType: "marketplace.product_create",
      entityId: body.id,
      entityLabel: [body.sku || body.id, displayProductName(body)].filter(Boolean).join(" · "),
      action: "create",
      payload: body,
      snapshot: null,
      diff: () => ({ entries: diffJson(null, body, "", [], 40) }),
      summary: `New product ${body.sku || body.id}`,
      apply: () => createProductWrite(body, { deferRevalidate }),
    });
    if (!gate.applied) return pendingApprovalResponse(gate.request, body);
    return NextResponse.json(gate.result, { status: 201 });
  } catch (error) {
    if (error instanceof ProductExistsError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    if (error instanceof VariantValidationError) {
      return NextResponse.json({ error: error.message, field: "colorVariants" }, { status: 400 });
    }
    if (error instanceof CmsReadError) return readFailureResponse(error);
    const schemaPending = schemaPendingResponse(error);
    if (schemaPending) return schemaPending;
    const message = error instanceof Error ? error.message : "Failed to persist product";
    if (/exceeds|too many images/i.test(message)) {
      return NextResponse.json({ error: message }, { status: 400 });
    }
    return publicApiError(error, "Failed to persist product");
  }
}
