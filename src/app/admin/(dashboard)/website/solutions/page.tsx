"use client";

import { showStaleDocumentToast } from "@/components/admin/stale-document-toast";
import { isStaleResponse } from "@/lib/cms/stale-document";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/layout/AdminPageHeader";
import { EditorGuard, ErrorState, FormSkeleton } from "@/components/admin/common";
import { SolutionsEditor } from "@/components/admin/solutions/SolutionsEditor";
import type { CmsCaseStudy } from "@/lib/cms/repositories/case-studies-repository";
import { Can } from "@/components/admin/permissions/Can";
import { AccessDenied } from "@/components/admin/permissions/AccessDenied";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { SolutionsPageSettings } from "@/lib/cms/repositories/solutions-page-repository";
import type { ShopCategory, ShopFilterOptions } from "@/lib/shop/types";
import { normalizeCategories, normalizeFilterOptions } from "@/lib/shop/filter-groups";
import { updateShopCatalog } from "@/lib/shop/catalog";
import { usePendingApprovalNotice } from "@/components/admin/approvals/use-pending-approval-notice";
import { PendingChangeBanner } from "@/components/admin/approvals/PendingChangeBanner";
import { withoutApprovalMeta } from "@/lib/cms/approvals/client";
import { cn } from "@/lib/utils";

export default function SolutionsPageAdmin() {
  const t = useTranslations("admin.website.solutions");
  const tCommon = useTranslations("admin.common");
  const [settings, setSettings] = useState<SolutionsPageSettings | null>(null);
  const [saved, setSaved] = useState<SolutionsPageSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const notifyPending = usePendingApprovalNotice();
  const [studies, setStudies] = useState<CmsCaseStudy[]>([]);
  const [studiesFailed, setStudiesFailed] = useState(false);
  const [categories, setCategories] = useState<ShopCategory[]>([]);
  const [filterOptions, setFilterOptions] = useState<ShopFilterOptions>({
    applications: [],
    cultures: [],
    certifications: [],
    countriesOfOrigin: [],
  });

  const dirty = useMemo(
    () => settings !== null && saved !== null && JSON.stringify(settings) !== JSON.stringify(saved),
    [settings, saved]
  );

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const [solutionsRes, filtersRes, studiesRes] = await Promise.all([
        fetch("/api/cms/solutions?forEdit=1", { cache: "no-store" }),
        fetch("/api/cms/marketplace/filters", { cache: "no-store" }),
        fetch("/api/cms/case-studies?fields=list", { cache: "no-store" }),
      ]);
      setStudiesFailed(!studiesRes.ok);
      setStudies(studiesRes.ok ? await studiesRes.json() : []);
      if (!solutionsRes.ok) throw new Error(tCommon("loadFailed"));
      const loaded = (await solutionsRes.json()) as SolutionsPageSettings;
      setSettings(loaded);
      setSaved(loaded);
      if (filtersRes.ok) {
        const filters = (await filtersRes.json()) as {
          categories: ShopCategory[];
          filterOptions: ShopFilterOptions;
        };
        const categoriesNext = normalizeCategories(filters.categories ?? []);
        const optionsNext = normalizeFilterOptions(filters.filterOptions);
        setCategories(categoriesNext);
        setFilterOptions(optionsNext);
        updateShopCatalog({ categories: categoriesNext, filterOptions: optionsNext });
      }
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
      const res = await fetch("/api/cms/solutions", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...settings, baseUpdatedAt: settings.updatedAt }),
      });
      const data = (await res.json()) as SolutionsPageSettings & { error?: string };
      if (isStaleResponse(res, data)) {
        showStaleDocumentToast(tCommon("staleDocument"), tCommon("reload"));
        return;
      }
      if (!res.ok) throw new Error(data.error ?? tCommon("saveFailed"));
      const next = withoutApprovalMeta(data);
      setSettings(next);
      setSaved(next);
      if (!notifyPending(data)) toast.success(t("saved"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("saveFailed"));
    } finally {
      setSaving(false);
    }
  }, [settings, notifyPending, t, tCommon]);

  if (loading) return <FormSkeleton />;
  if (loadFailed || !settings) {
    return <ErrorState message={tCommon("editorLoadFailed")} onRetry={() => void load()} />;
  }

  return (
    <Can module="website" action="edit" fallback={<AccessDenied />}>
      <div className="space-y-6">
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
                className="rounded-full bg-oboya-green text-white hover:bg-oboya-green/90"
              >
                {saving ? tCommon("saving") : t("save")}
              </Button>
            </div>
          }
        />

        <PendingChangeBanner entityType="solutions_page" entityId="solutions" />

        <SolutionsEditor
          settings={settings}
          saved={saved}
          onChange={setSettings}
          studies={studies}
          studiesFailed={studiesFailed}
          categories={categories}
          filterOptions={filterOptions}
        />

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
              <DialogTitle>{t("editor.discardTitle")}</DialogTitle>
              <DialogDescription>{t("editor.discardBody")}</DialogDescription>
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
