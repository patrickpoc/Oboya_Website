import { NextResponse } from "next/server";
import { z } from "zod";
import { readBoundedJson } from "@/lib/security/public-request";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import { cmsGuard } from "@/lib/cms/server/require-cms-auth";
import {
  approvalErrorResponse,
  pendingApprovalResponse,
  requiresApprovalFor,
} from "@/lib/cms/server/approvals.server";
import { submitBulkUpdateRequest } from "@/lib/cms/server/bulk-approval.server";
import { invalidBoostResponse } from "@/lib/cms/server/boost-guard";
import { ProductValidationError } from "@/lib/cms/server/product-validation.server";
import { VariantValidationError } from "@/lib/cms/server/product-writes.server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 120;

const bodySchema = z.object({
  products: z.array(z.record(z.string(), z.unknown())).max(5000).optional(),
});

/**
 * Bulk Update entry point. When the batch needs approval, the whole batch is
 * held as one change request; otherwise the client applies it as before.
 */
export async function POST(request: Request) {
  try {
    const auth = await cmsGuard("marketplace", "edit");
    if ("response" in auth) return auth.response;

    const raw = await readBoundedJson(request, 16 * 1024 * 1024);
    if (!raw.ok) return NextResponse.json({ error: "Invalid request" }, { status: raw.status });
    const parsedBody = bodySchema.safeParse(raw.body);
    if (!parsedBody.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    const body = parsedBody.data as { products?: CmsProduct[] };
    const boostError = invalidBoostResponse(Array.isArray(body.products) ? body.products : []);
    if (boostError) return boostError;

    if (!(await requiresApprovalFor(auth.user, "marketplace.bulk_update"))) {
      return NextResponse.json({ approvalRequired: false });
    }

    const products = Array.isArray(body.products)
      ? body.products.filter((p) => p?.id && p?.sku)
      : [];
    if (products.length === 0) {
      return NextResponse.json({ error: "products array is required" }, { status: 400 });
    }

    const changeRequest = await submitBulkUpdateRequest(auth.user, products);
    return pendingApprovalResponse(changeRequest, { approvalRequired: true });
  } catch (error) {
    if (error instanceof ProductValidationError) {
      return NextResponse.json(
        { error: error.message, field: error.field, productId: error.productId },
        { status: 400 }
      );
    }
    if (error instanceof VariantValidationError) {
      return NextResponse.json(
        { error: error.message, field: "colorVariants", productId: error.productId, sku: error.sku },
        { status: 400 }
      );
    }
    return approvalErrorResponse(error, "Failed to submit bulk update");
  }
}
