import { NextResponse } from "next/server";
import { cmsGuard } from "@/lib/cms/server/require-cms-auth";
import { readCmsSettings, saveCmsSettings } from "@/lib/cms/server/settings.server";
import { parseCmsSettingsPatch } from "@/lib/cms/settings/privacy";
import { addAuditLogDurable } from "@/lib/cms/server/audit-logs.server";

export async function GET() {
  const auth = await cmsGuard("settings", "view");
  if ("response" in auth) return auth.response;
  try {
    return NextResponse.json({ ok: true, settings: await readCmsSettings({ fresh: true }) });
  } catch (error) {
    console.error("Failed to read settings:", error);
    return NextResponse.json({ error: "Failed to read settings" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const auth = await cmsGuard("settings", "edit");
  if ("response" in auth) return auth.response;

  const patch = parseCmsSettingsPatch(await request.json().catch(() => null));
  if (!patch.ok) return NextResponse.json({ error: "Invalid settings" }, { status: 400 });
  try {
    const current = await readCmsSettings({ fresh: true });
    const next = { ...current, privacy: { ...current.privacy, dpoEmail: patch.dpoEmail } };
    await saveCmsSettings(next);
    try {
      await addAuditLogDurable({
        userId: auth.user.id,
        userName: auth.user.name,
        action: "settings.privacy",
        module: "settings",
        details: "privacy.dpoEmail updated",
      });
    } catch {
      // Audit is best-effort.
    }
    return NextResponse.json({ ok: true, settings: next });
  } catch (error) {
    console.error("Failed to save settings:", error);
    return NextResponse.json({ error: "Failed to save settings" }, { status: 500 });
  }
}
