import { NextResponse } from "next/server";
import { normalizeShopConfig, validateShopConfigForSave } from "@/lib/cms/shop-config/defaults";
import type { ShopConfig } from "@/lib/cms/shop-config/types";
import {
  readMarketplaceShopConfig,
  readMarketplaceShopConfigStrict,
  saveMarketplaceShopConfig,
} from "@/lib/cms/server/marketplace-config.server";
import { cmsGuard } from "@/lib/cms/server/require-cms-auth";
import {
  CmsReadError,
  isEditRead,
  readFailureResponse,
} from "@/lib/cms/server/strict-read";
import { noStoreHeaders } from "@/lib/security/http-cache";
import { publicApiError } from "@/lib/security/public-error";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: Request) {
  try {
    if (isEditRead(request)) {
      const auth = await cmsGuard("marketplace", "view");
      if ("response" in auth) return auth.response;
      return NextResponse.json(await readMarketplaceShopConfigStrict(), {
        headers: noStoreHeaders,
      });
    }
    const data = await readMarketplaceShopConfig();
    return NextResponse.json(data, { headers: noStoreHeaders });
  } catch (error) {
    if (error instanceof CmsReadError) return readFailureResponse(error);
    return NextResponse.json(
      { error: "Failed to load shop configuration" },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  try {
    const auth = await cmsGuard("marketplace", "edit");
    if ("response" in auth) return auth.response;

    const raw: unknown = await request.json().catch(() => null);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }
    let payload: ShopConfig;
    let validationError: string | null;
    try {
      payload = normalizeShopConfig(raw);
      validationError = validateShopConfigForSave(payload);
    } catch {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }
    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 });
    }

    const saved = await saveMarketplaceShopConfig(payload);
    return NextResponse.json(saved);
  } catch (error) {
    if (error instanceof CmsReadError) return readFailureResponse(error);
    return publicApiError(error, "Failed to save shop configuration");
  }
}
