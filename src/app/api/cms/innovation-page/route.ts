import { NextResponse } from "next/server";
import { normalizeInnovationPageSettings } from "@/lib/cms/repositories/innovation-page-repository";
import {
  readInnovationPageSettingsDurable,
  readInnovationPageSettingsStrict,
  saveInnovationPageSettingsDurable,
} from "@/lib/cms/server/innovation-page.server";
import { revalidateInnovationPages } from "@/lib/cms/revalidate-site";
import { CmsReadError, isEditRead, readFailureResponse } from "@/lib/cms/server/strict-read";
import { cmsGuard } from "@/lib/cms/server/require-cms-auth";
import {
  approvalErrorResponse,
  gateSettingsDocument,
} from "@/lib/cms/server/approvals.server";

export async function GET(request: Request) {
  try {
    if (isEditRead(request)) {
      // Guard first: the strict read uses the session client.
      const auth = await cmsGuard("website", "view");
      if ("response" in auth) return auth.response;
      return NextResponse.json(await readInnovationPageSettingsStrict());
    }
    return NextResponse.json(await readInnovationPageSettingsDurable());
  } catch (error) {
    if (error instanceof CmsReadError) return readFailureResponse(error);
    console.error("Failed to load Innovation page settings:", error);
    return NextResponse.json({ error: "Failed to load Innovation page settings" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const auth = await cmsGuard("website", "edit");
  if ("response" in auth) return auth.response;
  try {
    const input: unknown = await request.json();
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }
    // Normalize before the approval gate so approvers see what will be saved.
    const body = normalizeInnovationPageSettings(input);
    return await gateSettingsDocument({
      user: auth.user,
      changeType: "website.innovation_page",
      entityId: "innovation-page",
      entityLabel: "Innovation with Purpose",
      body,
      read: readInnovationPageSettingsStrict,
      save: saveInnovationPageSettingsDurable,
      revalidate: revalidateInnovationPages,
    });
  } catch (error) {
    return approvalErrorResponse(error, "Failed to save Innovation page settings");
  }
}
