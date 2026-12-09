"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/layout/AdminPageHeader";
import { Can } from "@/components/admin/permissions/Can";
import { AccessDenied } from "@/components/admin/permissions/AccessDenied";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { parseCmsSettingsPatch } from "@/lib/cms/settings/privacy";

export default function PrivacySettingsPage() {
  const t = useTranslations("admin.settings.privacy");
  const tCommon = useTranslations("admin.common");
  const [dpoEmail, setDpoEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const valid = parseCmsSettingsPatch({ privacy: { dpoEmail } }).ok;

  useEffect(() => {
    fetch("/api/cms/settings", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("load"))))
      .then((data: { settings: { privacy: { dpoEmail: string } } }) =>
        setDpoEmail(data.settings.privacy.dpoEmail)
      )
      .catch(() => toast.error(t("loadFailed")));
  }, [t]);

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/cms/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ privacy: { dpoEmail } }),
      });
      if (!res.ok) throw new Error("save");
      toast.success(t("saved"));
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Can module="settings" action="view" fallback={<AccessDenied />}>
      <AdminPageHeader title={t("title")} description={t("description")} />
      <div className="mt-6 grid max-w-xl gap-2 rounded-xl border border-border/60 bg-white p-5">
        <Label htmlFor="dpo-email">{t("dpoEmail")}</Label>
        <Input
          id="dpo-email"
          type="email"
          value={dpoEmail}
          onChange={(e) => setDpoEmail(e.target.value)}
          aria-invalid={dpoEmail !== "" && !valid}
        />
        <p className="text-xs text-muted-foreground">{t("dpoEmailHint")}</p>
        {dpoEmail !== "" && !valid ? (
          <p className="text-xs text-destructive">{t("invalidEmail")}</p>
        ) : null}
        <Can module="settings" action="edit">
          <Button className="mt-2 w-fit" onClick={save} disabled={saving || !valid}>
            {saving ? tCommon("saving") : tCommon("save")}
          </Button>
        </Can>
      </div>
    </Can>
  );
}
