import { NextResponse } from "next/server";
import { readJsonObject } from "@/lib/cms/server/read-json-body";
import {
  findHeaderInvalidLinks,
  normalizeHeaderSettings,
  type HeaderSettings,
} from "@/lib/cms/repositories/header-repository";
import {
  readHeaderSettingsDurable,
  readHeaderSettingsStrict,
  saveHeaderSettingsDurable,
} from "@/lib/cms/server/header.server";
import { revalidateSiteLayout } from "@/lib/cms/revalidate-site";
import { CmsReadError, isEditRead, readFailureResponse } from "@/lib/cms/server/strict-read";
import { cmsGuard } from "@/lib/cms/server/require-cms-auth";
import {
  approvalErrorResponse,
  gateSettingsDocument,
  stripApprovalMeta,
} from "@/lib/cms/server/approvals.server";

export async function GET(request: Request) {
  try {
    if (isEditRead(request)) {
      // Guard first: the strict read uses the session client.
      const auth = await cmsGuard("website", "view");
      if ("response" in auth) return auth.response;
      return NextResponse.json(await readHeaderSettingsStrict());
    }
    return NextResponse.json(await readHeaderSettingsDurable());
  } catch (error) {
    if (error instanceof CmsReadError) return readFailureResponse(error);
    console.error("Failed to load header settings:", error);
    return NextResponse.json({ error: "Failed to load header settings" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const auth = await cmsGuard("website", "edit");
  if ("response" in auth) return auth.response;
  try {
    const parsedBody = await readJsonObject(request);
    if ("response" in parsedBody) return parsedBody.response;
    const raw = stripApprovalMeta(parsedBody.body as unknown as HeaderSettings);
    const invalid = findHeaderInvalidLinks(raw);
    if (invalid.length > 0) {
      return NextResponse.json({ error: "Invalid links or contact values", fields: invalid }, { status: 400 });
    }
    return await gateSettingsDocument({
      user: auth.user,
      changeType: "website.header",
      entityId: "site-header",
      entityLabel: "Header",
      body: normalizeHeaderSettings(raw),
      read: readHeaderSettingsStrict,
      save: saveHeaderSettingsDurable,
      revalidate: revalidateSiteLayout,
    });
  } catch (error) {
    return approvalErrorResponse(error, "Failed to save header settings");
  }
}
