import { NextResponse } from "next/server";
import { getRoleDefinition } from "@/lib/cms/permissions/access-store";
import {
  CasdoorLinkError,
  approveCasdoorRequest,
  rejectCasdoorRequest,
} from "@/lib/cms/server/casdoor.server";
import { cmsGuardSuperAdmin } from "@/lib/cms/server/require-cms-auth";

type Params = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function errorStatus(error: CasdoorLinkError): number {
  if (error.code === "not_found") return 404;
  if (error.code === "conflict" || error.code === "policy") return 409;
  if (error.code === "invalid_role") return 400;
  return 500;
}

/** Approve (with the role for a new account) or reject a Casdoor request. */
export async function PATCH(request: Request, { params }: Params) {
  const auth = await cmsGuardSuperAdmin();
  if ("response" in auth) return auth.response;

  const { id } = await params;
  if (!UUID.test(id)) {
    return NextResponse.json({ error: "Request not found" }, { status: 404 });
  }

  let body: { action?: unknown; role?: unknown; note?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const note =
    typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 500) : null;

  try {
    if (body.action === "approve") {
      const role = typeof body.role === "string" ? body.role : "";
      if (!getRoleDefinition(role)?.active) {
        return NextResponse.json({ error: "Invalid role" }, { status: 400 });
      }
      const reviewed = await approveCasdoorRequest({
        requestId: id,
        actorId: auth.user.id,
        role,
        note,
      });
      return NextResponse.json({ ok: true, request: reviewed });
    }

    if (body.action === "reject") {
      const reviewed = await rejectCasdoorRequest({ requestId: id, actorId: auth.user.id, note });
      return NextResponse.json({ ok: true, request: reviewed });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (error) {
    if (error instanceof CasdoorLinkError) {
      console.error("Casdoor review failed:", error.message);
      return NextResponse.json({ error: error.message }, { status: errorStatus(error) });
    }
    console.error("Casdoor review failed:", error);
    return NextResponse.json({ error: "Failed to review the request" }, { status: 500 });
  }
}
