import { NextResponse } from "next/server";
import { normalizeBlogPageSettings, type BlogPageSettings } from "@/lib/cms/repositories/blog-page-repository";
import {
  readBlogPageSettingsDurable,
  readBlogPageSettingsStrict,
  saveBlogPageSettingsDurable,
} from "@/lib/cms/server/blog-page.server";
import { revalidateBlogPage } from "@/lib/cms/revalidate-site";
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
      const auth = await cmsGuard("blog", "view");
      if ("response" in auth) return auth.response;
      return NextResponse.json(await readBlogPageSettingsStrict());
    }
    return NextResponse.json(await readBlogPageSettingsDurable());
  } catch (error) {
    if (error instanceof CmsReadError) return readFailureResponse(error);
    console.error("Failed to load blog page settings:", error);
    return NextResponse.json({ error: "Failed to load blog page settings" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const auth = await cmsGuard("blog", "edit");
  if ("response" in auth) return auth.response;
  try {
    const raw = await request.json().catch(() => null);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new ApprovalError(400, "Invalid request body");
    }
    const body = normalizeBlogPageSettings(stripApprovalMeta(raw as BlogPageSettings));
    return await gateSettingsDocument({
      user: auth.user,
      changeType: "blog.page",
      entityId: "blog-page",
      entityLabel: "Blog Page",
      body,
      read: readBlogPageSettingsStrict,
      save: saveBlogPageSettingsDurable,
      revalidate: revalidateBlogPage,
    });
  } catch (error) {
    return approvalErrorResponse(error, "Failed to save blog page settings");
  }
}
