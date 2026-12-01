import { NextResponse } from "next/server";
import {
  LEGAL_PAGE_KINDS,
  normalizeLegalPageSettings,
  type LegalPageKind,
} from "@/lib/cms/repositories/legal-pages-repository";
import {
  readLegalPageSettingsDurable,
  readLegalPageSettingsStrict,
  saveLegalPageSettingsDurable,
} from "@/lib/cms/server/legal-pages.server";
import { revalidateLegalPages } from "@/lib/cms/revalidate-site";
import { CmsReadError, isEditRead, readFailureResponse } from "@/lib/cms/server/strict-read";
import { cmsGuard } from "@/lib/cms/server/require-cms-auth";
import { approvalErrorResponse, gateSettingsDocument } from "@/lib/cms/server/approvals.server";

type Ctx = { params: Promise<{ kind: string }> };

const META = {
  terms: { changeType: "website.terms", label: "Terms of Use" },
  privacy: { changeType: "website.privacy", label: "Privacy Policy" },
} as const;

async function kindOf(ctx: Ctx): Promise<LegalPageKind | null> {
  const { kind } = await ctx.params;
  return (LEGAL_PAGE_KINDS as string[]).includes(kind) ? (kind as LegalPageKind) : null;
}

const notFound = () => NextResponse.json({ error: "Unknown legal page" }, { status: 404 });

export async function GET(request: Request, ctx: Ctx) {
  const kind = await kindOf(ctx);
  if (!kind) return notFound();
  try {
    if (isEditRead(request)) {
      // Guard first: the strict read uses the session client.
      const auth = await cmsGuard("website", "view");
      if ("response" in auth) return auth.response;
      return NextResponse.json(await readLegalPageSettingsStrict(kind));
    }
    return NextResponse.json(await readLegalPageSettingsDurable(kind));
  } catch (error) {
    if (error instanceof CmsReadError) return readFailureResponse(error);
    console.error("Failed to load legal page:", error);
    return NextResponse.json({ error: "Failed to load legal page" }, { status: 500 });
  }
}

export async function PUT(request: Request, ctx: Ctx) {
  const auth = await cmsGuard("website", "edit");
  if ("response" in auth) return auth.response;
  const kind = await kindOf(ctx);
  if (!kind) return notFound();
  try {
    const input: unknown = await request.json();
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }
    // Normalize before the approval gate so approvers see what will be saved.
    const body = normalizeLegalPageSettings(kind, input);
    return await gateSettingsDocument({
      user: auth.user,
      changeType: META[kind].changeType,
      entityId: kind,
      entityLabel: META[kind].label,
      body,
      read: () => readLegalPageSettingsStrict(kind),
      save: (b) => saveLegalPageSettingsDurable(kind, b),
      revalidate: () => revalidateLegalPages(kind),
    });
  } catch (error) {
    return approvalErrorResponse(error, "Failed to save legal page");
  }
}
