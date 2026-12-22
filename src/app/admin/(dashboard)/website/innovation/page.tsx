"use client";

import { showStaleDocumentToast } from "@/components/admin/stale-document-toast";
import { isStaleResponse } from "@/lib/cms/stale-document";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/layout/AdminPageHeader";
import { EditorGuard, ErrorState, FormSkeleton } from "@/components/admin/common";
import { LocaleFieldTabs } from "@/components/admin/forms/LocaleFieldTabs";
import { ImageField } from "@/components/admin/media/ImageField";
import { Can } from "@/components/admin/permissions/Can";
import { AccessDenied } from "@/components/admin/permissions/AccessDenied";
import { usePendingApprovalNotice } from "@/components/admin/approvals/use-pending-approval-notice";
import { PendingChangeBanner } from "@/components/admin/approvals/PendingChangeBanner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { withoutApprovalMeta } from "@/lib/cms/approvals/client";
import type {
  InnovationFeaturedItem,
  InnovationPageSettings,
  InnovationValueItem,
} from "@/lib/cms/repositories/innovation-page-repository";
import type { CmsLocale, LocalizedString } from "@/lib/cms/types";

type TextKey = {
  [K in keyof InnovationPageSettings]: InnovationPageSettings[K] extends LocalizedString ? K : never;
}[keyof InnovationPageSettings];

export default function InnovationPageAdmin() {
  const t = useTranslations("admin.website.innovation");
  const tCommon = useTranslations("admin.common");
  const [settings, setSettings] = useState<InnovationPageSettings | null>(null);
  const [locale, setLocale] = useState<CmsLocale>("en");
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const notifyPending = usePendingApprovalNotice();
  const uid = useId();

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const res = await fetch("/api/cms/innovation-page?forEdit=1", { cache: "no-store" });
      if (!res.ok) throw new Error(tCommon("loadFailed"));
      setSettings(await res.json());
    } catch {
      setLoadFailed(true);
      toast.error(t("loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [t, tCommon]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount; the loader sets loading state before awaiting the API
    void load();
  }, [load]);

  const handleSave = async () => {
    if (!settings) return;
    try {
      const res = await fetch("/api/cms/innovation-page", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...settings, baseUpdatedAt: settings.updatedAt || undefined }),
      });
      const data = await res.json().catch(() => null);
      if (isStaleResponse(res, data)) {
        showStaleDocumentToast(tCommon("staleDocument"), tCommon("reload"));
        return;
      }
      if (!res.ok) throw new Error(tCommon("saveFailed"));
      if (data) setSettings(withoutApprovalMeta(data));
      if (!notifyPending(data)) toast.success(t("saved"));
    } catch {
      toast.error(t("saveFailed"));
    }
  };

  if (loading) return <FormSkeleton />;
  if (loadFailed || !settings) {
    return <ErrorState message={tCommon("editorLoadFailed")} onRetry={() => void load()} />;
  }

  const patch = (next: Partial<InnovationPageSettings>) => setSettings({ ...settings, ...next });

  const field = (key: TextKey, label: string, multiline = false) => (
    <div className="space-y-1.5" key={key}>
      <Label htmlFor={`${uid}-${key}`}>{label}</Label>
      {multiline ? (
        <Textarea
          id={`${uid}-${key}`}
          rows={5}
          value={settings[key][locale]}
          onChange={(e) => patch({ [key]: { ...settings[key], [locale]: e.target.value } })}
        />
      ) : (
        <Input
          id={`${uid}-${key}`}
          value={settings[key][locale]}
          onChange={(e) => patch({ [key]: { ...settings[key], [locale]: e.target.value } })}
        />
      )}
    </div>
  );

  const listItem = <K extends "valueItems" | "featuredItems">(
    key: K,
    index: number,
    item: InnovationValueItem | InnovationFeaturedItem
  ) => {
    const update = (p: Partial<InnovationFeaturedItem>) =>
      patch({
        [key]: (settings[key] as InnovationValueItem[]).map((it, i) =>
          i === index ? { ...it, ...p } : it
        ),
      } as Partial<InnovationPageSettings>);
    const text = (name: "title" | "body" | "imageAlt", label: string, multiline = false) => {
      const set = (v: string) => update({ [name]: { ...item[name], [locale]: v } });
      return (
        <div className="space-y-1.5">
          <Label htmlFor={`${uid}-${key}-${index}-${name}`}>{label}</Label>
          {multiline ? (
            <Textarea id={`${uid}-${key}-${index}-${name}`} rows={3} value={item[name][locale]} onChange={(e) => set(e.target.value)} />
          ) : (
            <Input id={`${uid}-${key}-${index}-${name}`} value={item[name][locale]} onChange={(e) => set(e.target.value)} />
          )}
        </div>
      );
    };
    return (
      <div key={index} className="space-y-4 rounded-lg border p-4">
        <p className="text-sm font-medium">
          {t(key === "valueItems" ? "valueItem" : "featuredItem", { index: index + 1 })}
        </p>
        {text("title", t("itemTitle"))}
        {text("body", t("itemBody"), true)}
        {text("imageAlt", t("imageAlt"))}
        <ImageField label={t("image")} value={item.image} onChange={(image) => update({ image })} />
        {"href" in item && (
          <div className="space-y-1.5">
            <Label htmlFor={`${uid}-${key}-${index}-href`}>{t("link")}</Label>
            <p className="text-xs text-muted-foreground">{t("linkHint")}</p>
            <Input id={`${uid}-${key}-${index}-href`} value={item.href} onChange={(e) => update({ href: e.target.value })} />
          </div>
        )}
      </div>
    );
  };

  return (
    <Can module="website" action="edit" fallback={<AccessDenied />}>
      <div>
        <AdminPageHeader title={t("title")} description={t("description")} />

        <PendingChangeBanner entityType="innovation_page" entityId="innovation-page" />

        <div className="grid max-w-3xl gap-6">
          <LocaleFieldTabs value={locale} onChange={setLocale}>
            {() => (
              <div className="grid gap-6">
                <Card>
                  <CardHeader>
                    <CardTitle>{t("heroSection")}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {field("metaTitle", t("metaTitle"))}
                    {field("heroTitle", t("heroTitle"))}
                    {field("heroBody", t("heroBody"), true)}
                    <ImageField
                      label={t("image")}
                      value={settings.heroImage}
                      onChange={(heroImage) => patch({ heroImage })}
                    />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>{t("valueSection")}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {field("valueTitle", t("valueTitle"))}
                    {settings.valueItems.map((item, i) => listItem("valueItems", i, item))}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>{t("featuredSection")}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {field("featuredTitle", t("featuredTitle"))}
                    {field("featuredLearnMore", t("featuredLearnMore"))}
                    {settings.featuredItems.map((item, i) => listItem("featuredItems", i, item))}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>{t("commitmentSection")}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {field("commitmentTitle", t("commitmentTitle"))}
                    {field("commitmentBody", t("commitmentBody"), true)}
                    {field("commitmentCta", t("commitmentCta"))}
                    <ImageField
                      label={t("image")}
                      value={settings.commitmentImage}
                      onChange={(commitmentImage) => patch({ commitmentImage })}
                    />
                  </CardContent>
                </Card>
              </div>
            )}
          </LocaleFieldTabs>

          <Button onClick={handleSave} className="w-fit rounded-full bg-oboya-green">
            {t("save")}
          </Button>
          <EditorGuard dirty onSave={() => void handleSave()} />
        </div>
      </div>
    </Can>
  );
}
