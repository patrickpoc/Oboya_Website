"use client";

import { showStaleDocumentToast } from "@/components/admin/stale-document-toast";
import { isStaleResponse } from "@/lib/cms/stale-document";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { EditorGuard, ErrorState, FormSkeleton } from "@/components/admin/common";
import { AdminPageHeader } from "@/components/admin/layout/AdminPageHeader";
import { LocaleFieldTabs } from "@/components/admin/forms/LocaleFieldTabs";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/admin/permissions/Can";
import type { HomepageSettings } from "@/lib/cms/repositories/homepage-repository";
import type { HomepageSectionSlug } from "@/lib/cms/homepage-sections";
import type { CmsLocale } from "@/lib/cms/types";
import type { HomepageSectionEditorProps } from "./shared";
import { AccessDenied } from "@/components/admin/permissions/AccessDenied";
import { usePendingApprovalNotice } from "@/components/admin/approvals/use-pending-approval-notice";
import { PendingChangeBanner } from "@/components/admin/approvals/PendingChangeBanner";
import { withoutApprovalMeta } from "@/lib/cms/approvals/client";

type HomepageSectionShellProps = {
  section: HomepageSectionSlug;
  children: (props: HomepageSectionEditorProps) => ReactNode;
};

export function HomepageSectionShell({ section, children }: HomepageSectionShellProps) {
  const t = useTranslations("admin.website.home");
  const tCommon = useTranslations("admin.common");
  // No seed: until the real document loads the editor (and Save) stays unavailable.
  const [settings, setSettings] = useState<HomepageSettings | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [baseline, setBaseline] = useState("");
  const [locale, setLocale] = useState<CmsLocale>("en");
  const [saving, setSaving] = useState(false);
  const notifyPending = usePendingApprovalNotice();

  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      const res = await fetch("/api/cms/homepage");
      if (!res.ok) throw new Error("load failed");
      const data = (await res.json()) as HomepageSettings;
      if (!data?.hero) throw new Error("malformed");
      setSettings(data);
      setBaseline(JSON.stringify(data));
    } catch {
      setLoadFailed(true);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount; state updates happen after the awaited request
    void load();
  }, [load]);

  const persistSettings = useCallback(
    async (next?: HomepageSettings) => {
      const payload = next ?? settings;
      if (!payload) return false;
      setSaving(true);
      try {
        const res = await fetch("/api/cms/homepage", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, baseUpdatedAt: payload.updatedAt }),
        });
        const data = (await res.json()) as HomepageSettings & { error?: string };
        if (isStaleResponse(res, data)) {
          showStaleDocumentToast(tCommon("staleDocument"), tCommon("reload"));
          return false;
        }
        if (!res.ok) {
          throw new Error(data.error ?? tCommon("saveFailed"));
        }
        setSettings(withoutApprovalMeta(data));
        setBaseline(JSON.stringify(withoutApprovalMeta(data)));
        if (!notifyPending(data)) toast.success(t("saved"));
        return true;
      } catch (error) {
        toast.error(error instanceof Error ? error.message : t("saveFailed"));
        return false;
      } finally {
        setSaving(false);
      }
    },
    [settings, t, tCommon, notifyPending]
  );

  const handleSave = () => {
    void persistSettings();
  };

  return (
    <Can module="website" action="edit" fallback={<AccessDenied />}>
      <div>
        <Link
          href="/admin/website/home"
          className="mb-4 inline-flex text-sm text-muted-foreground transition-colors hover:text-oboya-blue-dark"
        >
          {t("backToSections")}
        </Link>

        <AdminPageHeader
          title={t(`sections.${section}.title`)}
          description={t(`sections.${section}.description`)}
          actions={
            <Button
              onClick={handleSave}
              disabled={saving || !settings}
              className="rounded-full bg-oboya-green hover:bg-oboya-green/90"
            >
              {saving ? tCommon("saving") : tCommon("save")}
            </Button>
          }
        />

        <PendingChangeBanner entityType="homepage" entityId="homepage" />

        {loadFailed ? (
          <ErrorState message={tCommon("editorLoadFailed")} onRetry={() => void load()} />
        ) : !settings ? (
          <FormSkeleton />
        ) : (
          <LocaleFieldTabs value={locale} onChange={setLocale}>
            {(loc) =>
              children({
                settings,
                setSettings: setSettings as HomepageSectionEditorProps["setSettings"],
                locale: loc,
                persistSettings,
              })
            }
          </LocaleFieldTabs>
        )}
        <EditorGuard
          dirty={Boolean(settings) && Boolean(baseline) && JSON.stringify(settings) !== baseline}
          saving={saving}
          onSave={handleSave}
        />
      </div>
    </Can>
  );
}
