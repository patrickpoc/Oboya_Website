import { NextResponse } from "next/server";
import { isCasdoorConfigured } from "@/lib/auth/casdoor/config";
import {
  CasdoorLinkError,
  getCasdoorLinkInfo,
  syncCasdoorProfile,
  unlinkCasdoorAccount,
} from "@/lib/cms/server/casdoor.server";
import { cmsGuardSession } from "@/lib/cms/server/require-cms-auth";
import { isServiceRoleConfigured } from "@/lib/supabase/admin";

function unavailable() {
  return NextResponse.json({ error: "Casdoor is not configured" }, { status: 503 });
}

/** Casdoor link state and imported account fields for the signed-in admin. */
export async function GET() {
  const auth = await cmsGuardSession();
  if ("response" in auth) return auth.response;

  if (!isServiceRoleConfigured()) {
    return NextResponse.json({ configured: false, link: null });
  }
  try {
    const link = await getCasdoorLinkInfo(auth.user.id);
    return NextResponse.json({ configured: isCasdoorConfigured(), link });
  } catch (error) {
    console.error("Failed to load Casdoor link:", error);
    return NextResponse.json({ error: "Failed to load Casdoor link" }, { status: 500 });
  }
}

/** Copies the imported Casdoor name/title (and empty contact fields) into the profile. */
export async function POST() {
  const auth = await cmsGuardSession();
  if ("response" in auth) return auth.response;
  if (!isServiceRoleConfigured()) return unavailable();

  try {
    const synced = await syncCasdoorProfile(auth.user.id);
    if (!synced) {
      return NextResponse.json({ error: "No linked Casdoor account" }, { status: 409 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Casdoor profile sync failed:", error);
    return NextResponse.json({ error: "Failed to sync from Casdoor" }, { status: 500 });
  }
}

export async function DELETE() {
  const auth = await cmsGuardSession();
  if ("response" in auth) return auth.response;
  if (!isServiceRoleConfigured()) return unavailable();

  try {
    await unlinkCasdoorAccount(auth.user.id, auth.user.name);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof CasdoorLinkError && error.code === "no_password") {
      return NextResponse.json({ error: "no_password" }, { status: 409 });
    }
    console.error("Casdoor unlink failed:", error);
    return NextResponse.json({ error: "Failed to unlink Casdoor" }, { status: 500 });
  }
}
