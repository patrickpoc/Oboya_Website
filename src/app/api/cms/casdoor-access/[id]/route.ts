import { NextResponse } from "next/server";
import { z } from "zod";
import { getRoleDefinition } from "@/lib/cms/permissions/access-store";
import {
  CasdoorLinkError,
  approveCasdoorRequest,
  rejectCasdoorRequest,
} from "@/lib/cms/server/casdoor.server";
import { cmsGuardSuperAdmin } from "@/lib/cms/server/require-cms-auth";
import { publicApiError } from "@/lib/security/public-error";

type Params = { params: Promise<{ id: string }> };

const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("approve"),
    role: z.string().min(1).max(64),
    note: z.string().trim().max(500).optional(),
  }),
  z.object({ action: z.literal("reject"), note: z.string().trim().max(500).optional() }),
]);

const CLIENT_MESSAGES: Partial<Record<CasdoorLinkError["code"], [string, number]>> = {
  not_found: ["Request not found or already reviewed", 404],
  conflict: ["This Casdoor account conflicts with an existing admin user", 409],
  policy: ["This Casdoor account is not allowed by policy", 409],
  invalid_role: ["Invalid role", 400],
};

/** Approve (with the role for a new account) or reject a Casdoor request. */
export async function PATCH(request: Request, { params }: Params) {
  const auth = await cmsGuardSuperAdmin();
  if ("response" in auth) return auth.response;

  const { id } = await params;
  if (!z.guid().safeParse(id).success) {
    return NextResponse.json({ error: "Request not found" }, { status: 404 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const body = parsed.data;
  const note = body.note || null;

  try {
    if (body.action === "approve") {
      if (!getRoleDefinition(body.role)?.active) {
        return NextResponse.json({ error: "Invalid role" }, { status: 400 });
      }
      const reviewed = await approveCasdoorRequest({
        requestId: id,
        actorId: auth.user.id,
        actorName: auth.user.name,
        role: body.role,
        note,
      });
      return NextResponse.json({ ok: true, request: reviewed });
    }

    const reviewed = await rejectCasdoorRequest({
      requestId: id,
      actorId: auth.user.id,
      actorName: auth.user.name,
      note,
    });
    return NextResponse.json({ ok: true, request: reviewed });
  } catch (error) {
    const mapped = error instanceof CasdoorLinkError ? CLIENT_MESSAGES[error.code] : undefined;
    return publicApiError(
      error,
      mapped?.[0] ?? "Failed to review the request",
      mapped?.[1] ?? 500
    );
  }
}
