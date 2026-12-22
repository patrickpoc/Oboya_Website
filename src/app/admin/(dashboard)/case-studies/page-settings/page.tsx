"use client";

import { showStaleDocumentToast } from "@/components/admin/stale-document-toast";
import { isStaleResponse } from "@/lib/cms/stale-document";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/layout/AdminPageHeader";
import { EditorGuard, ErrorState, FormSkeleton } from "@/components/admin/common";
import { LocaleFieldTabs } from "@/components/admin/forms/LocaleFieldTabs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { withoutApprovalMeta } from "@/lib/cms/approvals/client";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import type {
  CaseStudiesPageSettings,
  CaseStudiesPageTextKey,
} from "@/lib/cms/repositories/case-studies-page-repository";
import type { CmsLocale } from "@/lib/cms/types";
import { Can } from "@/components/admin/permissions/Can";
import { AccessDenied } from "@/components/admin/permissions/AccessDenied";
import { usePendingApprovalNotice } from "@/components/admin/approvals/use-pending-approval-notice";
import { PendingChangeBanner } from "@/components/admin/approvals/PendingChangeBanner";

const SECTIONS: Array<{
  title: "heroSection" | "introSection" | "labelsSection" | "seoSection";
  fields: Array<{ key: CaseStudiesPageTextKey; rows?: number }>;
}> = [
  { title: "heroSection", fields: [{ key: "heroTitle" }, { key: "heroBody", rows: 4 }] },
  { title: "introSection", fields: [{ key: "introTitle", rows: 2 }, { key: "introBody", rows: 4 }] },
  {
    title: "labelsSection",
    fields: [
      { key: "emptyState" },
      { key: "findOutMore" },
      { key: "resultLabel" },
      { key: "factClient" },
      { key: "factCountry" },
      { key: "factIndustry" },
    ],
  },
  { title: "seoSection", fields: [{ key: "metaTitle" }, { key: "metaDescription", rows: 3 }] },
];

export default function CaseStudiesPageSettingsAdmin() {
  const t = useTranslations("admin.caseStudies.pageSettings");
  const tCommon = useTranslations("admin.common");
  const [saved, setSaved] = useState<CaseStudiesPageSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [settings, setSettings] = useState<CaseStudiesPageSettings | null>(null);
  const [locale, setLocale] = useState<CmsLocale>("en");
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const notifyPending = usePendingApprovalNotice();

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const res = await fetch("/api/cms/case-studies-page?forEdit=1", { cache: "no-store" });
      if (!res.ok) throw new Error(tCommon("loadFailed"));
      const data = (await res.json()) as CaseStudiesPageSettings;
      setSettings(data);
      setSaved(data);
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

  const dirty = useMemo(
    () => settings !== null && saved !== null && JSON.stringify(settings) !== JSON.stringify(saved),
    [settings, saved]
  );

  const handleSave = async () => {
    if (!settings || saving) return;
    setSaving(true);
    try {
      const res = await fetch("/api/cms/case-studies-page", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...settings, baseUpdatedAt: settings.updatedAt || undefined }),
      });
      const data = (await res.json().catch(() => null)) as (CaseStudiesPageSettings & { pendingApproval?: unknown }) | null;
      if (isStaleResponse(res, data)) {
        showStaleDocumentToast(tCommon("staleDocument"), tCommon("reload"));
        return;
      }
      if (!res.ok) throw new Error(tCommon("saveFailed"));
      if (data && !notifyPending(data)) {
        const next = withoutApprovalMeta(data);
        setSettings(next);
        setSaved(next);
        toast.success(t("saved"));
      } else if (!data) toast.success(t("saved"));
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <FormSkeleton />;
  if (loadFailed || !settings) {
    return <ErrorState message={tCommon("editorLoadFailed")} onRetry={() => void load()} />;
  }

  return (
    <Can module="case_studies" action="edit" fallback={<AccessDenied />}>
      <div>
        <AdminPageHeader title={t("title")} description={t("description")} />

        <PendingChangeBanner entityType="case_studies_page" entityId="case-studies-page" />

        <div className="grid max-w-3xl gap-6">
          <p className="text-sm text-muted-foreground">{t("defaultHint")}</p>
          <LocaleFieldTabs value={locale} onChange={setLocale}>
            {(loc) => (
              <div className="grid gap-6">
                {SECTIONS.map((section) => (
                  <Card key={section.title}>
                    <CardHeader>
                      <CardTitle>{t(section.title)}</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {section.fields.map(({ key, rows }) => {
                        const id = `cs-page-${key}-${loc}`;
                        const onChange = (value: string) =>
                          setSettings({ ...settings, [key]: { ...settings[key], [loc]: value } });
                        return (
                          <div key={key} className="space-y-1.5">
                            <Label htmlFor={id}>{t(key)}</Label>
                            {rows ? (
                              <Textarea
                                id={id}
                                value={settings[key][loc]}
                                onChange={(e) => onChange(e.target.value)}
                                rows={rows}
                              />
                            ) : (
                              <Input
                                id={id}
                                value={settings[key][loc]}
                                onChange={(e) => onChange(e.target.value)}
                              />
                            )}
                          </div>
                        );
                      })}
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </LocaleFieldTabs>

          <Button onClick={() => void handleSave()} disabled={saving || !dirty} className="w-fit rounded-full bg-oboya-green">
            {saving ? tCommon("saving") : t("save")}
          </Button>
          <EditorGuard
            dirty={dirty}
            saving={saving}
            onSave={() => void handleSave()}
            onDiscard={() => setDiscardOpen(true)}
            saveLabel={t("save")}
          />
          <Dialog open={discardOpen} onOpenChange={setDiscardOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{t("discardTitle")}</DialogTitle>
                <DialogDescription>{t("discardBody")}</DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setDiscardOpen(false)}>
                  {tCommon("cancel")}
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => {
                    if (saved) setSettings(saved);
                    setDiscardOpen(false);
                  }}
                >
                  {tCommon("discard")}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>
    </Can>
  );
}
