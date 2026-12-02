import { NextResponse } from "next/server";
import {
  normalizeSolutionsPageSettings,
  type SolutionsPageSettings,
} from "@/lib/cms/repositories/solutions-page-repository";
import {
  assertFeaturedCaseStudiesValid,
  readSolutionsPageSettingsDurable,
  readSolutionsPageSettingsStrict,
  saveSolutionsPageSettingsDurable,
} from "@/lib/cms/server/solutions-page.server";
import { CmsReadError, isEditRead, readFailureResponse } from "@/lib/cms/server/strict-read";
import { cmsGuard } from "@/lib/cms/server/require-cms-auth";
import { revalidateSolutionsPages } from "@/lib/cms/revalidate-site";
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
      const auth = await cmsGuard("website", "view");
      if ("response" in auth) return auth.response;
      return NextResponse.json(await readSolutionsPageSettingsStrict());
    }
    return NextResponse.json(await readSolutionsPageSettingsDurable());
  } catch (error) {
    if (error instanceof CmsReadError) return readFailureResponse(error);
    console.error("Failed to load solutions settings:", error);
    return NextResponse.json(
      { error: "Failed to load solutions settings" },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  const auth = await cmsGuard("website", "edit");
  if ("response" in auth) return auth.response;

  try {
    const raw = await request.json().catch(() => null);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new ApprovalError(400, "Invalid request body");
    }
    const body = normalizeSolutionsPageSettings(
      stripApprovalMeta(raw as SolutionsPageSettings)
    );
    await assertFeaturedCaseStudiesValid(body, await readSolutionsPageSettingsStrict());
    return await gateSettingsDocument({
      user: auth.user,
      changeType: "website.solutions",
      entityId: "solutions",
      entityLabel: "Solutions",
      body,
      read: readSolutionsPageSettingsStrict,
      save: saveSolutionsPageSettingsDurable,
      revalidate: revalidateSolutionsPages,
    });
  } catch (error) {
    return approvalErrorResponse(error, "Failed to save solutions settings");
  }
}
