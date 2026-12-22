import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { normalizeContactTeam } from "@/lib/cms/repositories/contact-team-repository";
import { readContactTeam } from "@/lib/cms/readers";
import {
  assertTeamRegions,
  readContactPageSettingsStrict,
} from "@/lib/cms/server/contact-page.server";
import {
  readContactTeamStrict,
  saveContactTeamDurable,
} from "@/lib/cms/server/contact-team.server";
import { revalidateContactPages } from "@/lib/cms/revalidate-site";
import { STALE_DOCUMENT_ERROR } from "@/lib/cms/stale-document";
import { CmsReadError, isEditRead, readFailureResponse } from "@/lib/cms/server/strict-read";
import { cmsGuard } from "@/lib/cms/server/require-cms-auth";
import {
  approvalErrorResponse,
  gateSettingsDocument,
} from "@/lib/cms/server/approvals.server";

/** The stored doc is a bare array (no updatedAt), so its version is a content hash. */
const versionOf = (team: unknown) =>
  createHash("sha1").update(JSON.stringify(team)).digest("hex");
const VERSION_HEADER = "x-document-version";

export async function GET(request: Request) {
  try {
    if (isEditRead(request)) {
      // Guard first: the strict read uses the session client.
      const auth = await cmsGuard("website", "view");
      if ("response" in auth) return auth.response;
      const team = await readContactTeamStrict();
      return NextResponse.json(team, { headers: { [VERSION_HEADER]: versionOf(team) } });
    }
    // Public read: enabled people only (disabled contacts must not leak).
    return NextResponse.json(await readContactTeam());
  } catch (error) {
    if (error instanceof CmsReadError) return readFailureResponse(error);
    console.error("Failed to load contact team:", error);
    return NextResponse.json({ error: "Failed to load contact team" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const auth = await cmsGuard("website", "edit");
  if ("response" in auth) return auth.response;
  try {
    const input: unknown = await request.json().catch(() => null);
    if (!Array.isArray(input)) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }
    // Normalize before the approval gate so approvers see what will be saved.
    const body = normalizeContactTeam(input);
    assertTeamRegions(body, (await readContactPageSettingsStrict()).filters.map((f) => f.id));
    const base = request.headers.get("x-base-version");
    if (base === null) {
      console.warn("[cms] contact-team PUT without base version (concurrency check skipped)");
    } else {
      const current = await readContactTeamStrict();
      if (versionOf(current) !== base) {
        return NextResponse.json(
          { error: STALE_DOCUMENT_ERROR, updatedAt: versionOf(current) },
          { status: 409 }
        );
      }
    }
    const res = await gateSettingsDocument({
      user: auth.user,
      changeType: "website.contact_team",
      entityId: "contact-team",
      entityLabel: "Contact team",
      body,
      read: readContactTeamStrict,
      save: saveContactTeamDurable,
      revalidate: revalidateContactPages,
    });
    if (res.status === 200) {
      res.headers.set(VERSION_HEADER, versionOf(await readContactTeamStrict()));
    }
    return res;
  } catch (error) {
    return approvalErrorResponse(error, "Failed to save contact team");
  }
}
