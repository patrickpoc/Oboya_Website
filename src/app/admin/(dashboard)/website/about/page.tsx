"use client";

import { showStaleDocumentToast } from "@/components/admin/stale-document-toast";
import { isStaleResponse } from "@/lib/cms/stale-document";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/layout/AdminPageHeader";
import { EditorGuard, ErrorState, FormSkeleton } from "@/components/admin/common";
import { LocaleFieldTabs } from "@/components/admin/forms/LocaleFieldTabs";
import { ImpactSectionEditor } from "@/components/admin/about/ImpactSectionEditor";
import { OtherSectionsEditor } from "@/components/admin/about/OtherSectionsEditor";
import { ValuesSectionEditor } from "@/components/admin/about/ValuesSectionEditor";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { Can } from "@/components/admin/permissions/Can";
import { AccessDenied } from "@/components/admin/permissions/AccessDenied";
import type { AboutPageSettings } from "@/lib/cms/repositories/about-page-repository";
import type { CmsLocale } from "@/lib/cms/types";
import { usePendingApprovalNotice } from "@/components/admin/approvals/use-pending-approval-notice";
import { PendingChangeBanner } from "@/components/admin/approvals/PendingChangeBanner";
import { withoutApprovalMeta } from "@/lib/cms/approvals/client";

export default function AboutPageAdmin() {
  const t = useTranslations("admin.website.about");
  const tCommon = useTranslations("admin.common");
  const [settings, setSettings] = useState<AboutPageSettings | null>(null);
  const [locale, setLocale] = useState<CmsLocale>("en");
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saved, setSaved] = useState<AboutPageSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const notifyPending = usePendingApprovalNotice();

  const dirty = useMemo(
    () => settings !== null && saved !== null && JSON.stringify(settings) !== JSON.stringify(saved),
    [settings, saved]
  );

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const res = await fetch("/api/cms/about?forEdit=1", { cache: "no-store" });
      if (!res.ok) throw new Error(tCommon("loadFailed"));
      const loaded = (await res.json()) as AboutPageSettings;
      setSettings(loaded);
      setSaved(loaded);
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

  const handleSave = useCallback(async () => {
    if (!settings) return;
    setSaving(true);
    try {
      const res = await fetch("/api/cms/about", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...settings, baseUpdatedAt: settings.updatedAt }),
      });
      const data = (await res.json()) as AboutPageSettings & {
        error?: string;
      };
      if (isStaleResponse(res, data)) {
        showStaleDocumentToast(tCommon("staleDocument"), tCommon("reload"));
        return;
      }
      if (!res.ok) {
        throw new Error(data.error ?? tCommon("saveFailed"));
      }
      const next = withoutApprovalMeta(data);
      setSettings(next);
      setSaved(next);
      if (!notifyPending(data)) toast.success(t("saved"));
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : t("saveFailed")
      );
    } finally {
      setSaving(false);
    }
  }, [settings, notifyPending, t, tCommon]);

  if (loading) return <FormSkeleton />;
  if (loadFailed || !settings) {
    return <ErrorState message={tCommon("editorLoadFailed")} onRetry={() => void load()} />;
  }

  return (
    <Can
      module="website"
      action="edit"
      fallback={
        <AccessDenied />
      }
    >
      <div>
        <AdminPageHeader
          title={t("title")}
          description={t("description")}
          actions={
            <div className="flex items-center gap-3">
              <span
                className={cn(
                  "hidden items-center gap-1.5 text-xs font-medium sm:inline-flex",
                  dirty ? "text-oboya-orange" : "text-muted-foreground"
                )}
                role="status"
              >
                <span
                  className={cn("size-2 rounded-full", dirty ? "bg-oboya-orange" : "bg-oboya-green")}
                  aria-hidden
                />
                {dirty ? tCommon("unsavedChanges") : tCommon("allChangesSaved")}
              </span>
              <Button
                onClick={() => void handleSave()}
                disabled={saving}
                className="rounded-full bg-oboya-green hover:bg-oboya-green/90"
              >
                {saving ? tCommon("saving") : tCommon("save")}
              </Button>
            </div>
          }
        />

        <PendingChangeBanner entityType="about_page" entityId="about" />

        <LocaleFieldTabs value={locale} onChange={setLocale}>
          {(loc) => (
            <div className="grid max-w-4xl gap-6">
              <ImpactSectionEditor
                settings={settings}
                setSettings={(next) => {
                  setSettings((prev) => {
                    if (!prev) return prev;
                    return typeof next === "function" ? next(prev) : next;
                  });
                }}
                locale={loc}
              />
              <ValuesSectionEditor
                settings={settings}
                setSettings={(next) => {
                  setSettings((prev) => {
                    if (!prev) return prev;
                    return typeof next === "function" ? next(prev) : next;
                  });
                }}
                locale={loc}
              />
              <h2 className="text-lg font-semibold">{t("otherSections")}</h2>
              <p className="-mt-4 text-sm text-muted-foreground">{t("otherSectionsHint")}</p>
              <OtherSectionsEditor
                settings={settings}
                setSettings={(next) => {
                  setSettings((prev) => {
                    if (!prev) return prev;
                    return typeof next === "function" ? next(prev) : next;
                  });
                }}
                locale={loc}
              />
            </div>
          )}
        </LocaleFieldTabs>
        <EditorGuard
          dirty={dirty}
          saving={saving}
          onSave={() => void handleSave()}
          onDiscard={() => setDiscardOpen(true)}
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
    </Can>
  );
}
