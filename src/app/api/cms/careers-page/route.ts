import { NextResponse } from "next/server";
import { normalizeCareersPageSettings, type CareersPageSettings } from "@/lib/cms/repositories/careers-page-repository";
import {
  readCareersPageSettingsDurable,
  readCareersPageSettingsStrict,
  saveCareersPageSettingsDurable,
} from "@/lib/cms/server/careers-page.server";
import { revalidateCareersPage } from "@/lib/cms/revalidate-site";
import { CmsReadError, isEditRead, readFailureResponse } from "@/lib/cms/server/strict-read";
import { cmsGuard } from "@/lib/cms/server/require-cms-auth";
import {
  ApprovalError,
  approvalErrorResponse,
  gateSettingsDocument,
  stripApprovalMeta,
} from "@/lib/cms/server/approvals.server";

export async function GET(request: Request) {
  try {
    if (isEditRead(request)) {
      // Guard first: the strict read uses the session client.
      const auth = await cmsGuard("careers", "view");
      if ("response" in auth) return auth.response;
      return NextResponse.json(await readCareersPageSettingsStrict());
    }
    return NextResponse.json(await readCareersPageSettingsDurable());
  } catch (error) {
    if (error instanceof CmsReadError) return readFailureResponse(error);
    console.error("Failed to load careers page settings:", error);
    return NextResponse.json({ error: "Failed to load careers page settings" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const auth = await cmsGuard("careers", "edit");
  if ("response" in auth) return auth.response;
  try {
    const raw = await request.json().catch(() => null);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new ApprovalError(400, "Invalid request body");
    }
    const body = normalizeCareersPageSettings(stripApprovalMeta(raw as CareersPageSettings));
    return await gateSettingsDocument({
      user: auth.user,
      changeType: "careers.page",
      entityId: "careers-page",
      entityLabel: "Careers Page",
      body,
      read: readCareersPageSettingsStrict,
      save: saveCareersPageSettingsDurable,
      revalidate: revalidateCareersPage,
    });
  } catch (error) {
    return approvalErrorResponse(error, "Failed to save careers page settings");
  }
}
