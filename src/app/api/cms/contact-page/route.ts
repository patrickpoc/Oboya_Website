import { NextResponse } from "next/server";
import { normalizeContactPageSettings, type ContactPageSettings } from "@/lib/cms/repositories/contact-page-repository";
import {
  assertFiltersKeepTeam,
  readContactPageSettingsDurable,
  readContactPageSettingsStrict,
  saveContactPageSettingsDurable,
} from "@/lib/cms/server/contact-page.server";
import { revalidateContactPages } from "@/lib/cms/revalidate-site";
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
      const auth = await cmsGuard("website", "view");
      if ("response" in auth) return auth.response;
      return NextResponse.json(await readContactPageSettingsStrict());
    }
    return NextResponse.json(await readContactPageSettingsDurable());
  } catch (error) {
    if (error instanceof CmsReadError) return readFailureResponse(error);
    console.error("Failed to load contact page settings:", error);
    return NextResponse.json({ error: "Failed to load contact page settings" }, { status: 500 });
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
    // Normalize before the approval gate so approvers see what will be saved.
    const body = normalizeContactPageSettings(stripApprovalMeta(raw as ContactPageSettings));
    // Fail fast (before any approval request) when a removed filter still has people.
    await assertFiltersKeepTeam(body);
    return await gateSettingsDocument({
      user: auth.user,
      changeType: "website.contact_page",
      entityId: "contact-page",
      entityLabel: "Contact page",
      body,
      read: readContactPageSettingsStrict,
      save: saveContactPageSettingsDurable,
      revalidate: revalidateContactPages,
    });
  } catch (error) {
    return approvalErrorResponse(error, "Failed to save contact page settings");
  }
}
