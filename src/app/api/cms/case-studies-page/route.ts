import { NextResponse } from "next/server";
import { normalizeCaseStudiesPageSettings, type CaseStudiesPageSettings } from "@/lib/cms/repositories/case-studies-page-repository";
import {
  readCaseStudiesPageSettingsDurable,
  readCaseStudiesPageSettingsStrict,
  saveCaseStudiesPageSettingsDurable,
} from "@/lib/cms/server/case-studies-page.server";
import { revalidateCaseStudiesPages } from "@/lib/cms/revalidate-site";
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
      const auth = await cmsGuard("case_studies", "view");
      if ("response" in auth) return auth.response;
      return NextResponse.json(await readCaseStudiesPageSettingsStrict());
    }
    return NextResponse.json(await readCaseStudiesPageSettingsDurable());
  } catch (error) {
    if (error instanceof CmsReadError) return readFailureResponse(error);
    console.error("Failed to load case studies page settings:", error);
    return NextResponse.json({ error: "Failed to load case studies page settings" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const auth = await cmsGuard("case_studies", "edit");
  if ("response" in auth) return auth.response;
  try {
    const raw = await request.json().catch(() => null);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new ApprovalError(400, "Invalid request body");
    }
    const body = normalizeCaseStudiesPageSettings(stripApprovalMeta(raw as CaseStudiesPageSettings));
    return await gateSettingsDocument({
      user: auth.user,
      changeType: "case_studies.page",
      entityId: "case-studies-page",
      entityLabel: "Case Studies Page",
      body,
      read: readCaseStudiesPageSettingsStrict,
      save: saveCaseStudiesPageSettingsDurable,
      revalidate: revalidateCaseStudiesPages,
    });
  } catch (error) {
    return approvalErrorResponse(error, "Failed to save case studies page settings");
  }
}
