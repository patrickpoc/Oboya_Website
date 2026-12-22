"use client";

import { showStaleDocumentToast } from "@/components/admin/stale-document-toast";
import { isStaleResponse } from "@/lib/cms/stale-document";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/layout/AdminPageHeader";
import { EditorGuard, ErrorState, FormSkeleton } from "@/components/admin/common";
import { LocaleFieldTabs } from "@/components/admin/forms/LocaleFieldTabs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import type { NewsPageSettings } from "@/lib/cms/repositories/news-page-repository";
import type { CmsLocale } from "@/lib/cms/types";
import { withoutApprovalMeta } from "@/lib/cms/approvals/client";
import { Can } from "@/components/admin/permissions/Can";
import { AccessDenied } from "@/components/admin/permissions/AccessDenied";
import { usePendingApprovalNotice } from "@/components/admin/approvals/use-pending-approval-notice";
import { PendingChangeBanner } from "@/components/admin/approvals/PendingChangeBanner";

export default function NewsPageAdmin() {
  const t = useTranslations("admin.website.news");
  const tCommon = useTranslations("admin.common");
  const [settings, setSettings] = useState<NewsPageSettings | null>(null);
  const [locale, setLocale] = useState<CmsLocale>("en");
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const notifyPending = usePendingApprovalNotice();

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const res = await fetch("/api/cms/news-page?forEdit=1", { cache: "no-store" });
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
      const res = await fetch("/api/cms/news-page", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...settings, baseUpdatedAt: settings.updatedAt }),
      });
      const data = await res.json().catch(() => null);
      if (isStaleResponse(res, data)) {
        showStaleDocumentToast(tCommon("staleDocument"), tCommon("reload"));
        return;
      }
      if (!res.ok) throw new Error(tCommon("saveFailed"));
      if (data) setSettings(withoutApprovalMeta(data) as NewsPageSettings);
      if (!notifyPending(data)) toast.success(t("saved"));
    } catch {
      toast.error(t("saveFailed"));
    }
  };

  if (loading) return <FormSkeleton />;
  if (loadFailed || !settings) {
    return <ErrorState message={tCommon("editorLoadFailed")} onRetry={() => void load()} />;
  }

  return (
    <Can module="website" action="edit" fallback={<AccessDenied />}>
      <div>
        <AdminPageHeader
          title={t("title")}
          description={t("description")}
        />

        <PendingChangeBanner entityType="news_page" entityId="news-page" />

        <div className="grid max-w-3xl gap-6">
          <Card>
            <CardHeader>
              <CardTitle>{t("heroSection")}</CardTitle>
            </CardHeader>
            <CardContent>
              <LocaleFieldTabs value={locale} onChange={setLocale}>
                {(loc) => (
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <Label>{t("titleLabel")}</Label>
                      <Input
                        value={settings.title[loc]}
                        onChange={(e) =>
                          setSettings({ ...settings, title: { ...settings.title, [loc]: e.target.value } })
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>{t("subtitleLabel")}</Label>
                      <textarea
                        value={settings.subtitle[loc]}
                        onChange={(e) =>
                          setSettings({ ...settings, subtitle: { ...settings.subtitle, [loc]: e.target.value } })
                        }
                        rows={3}
                        className="w-full rounded-lg border border-input px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>{t("introLabel")}</Label>
                      <textarea
                        value={settings.intro[loc]}
                        onChange={(e) =>
                          setSettings({ ...settings, intro: { ...settings.intro, [loc]: e.target.value } })
                        }
                        rows={4}
                        className="w-full rounded-lg border border-input px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                )}
              </LocaleFieldTabs>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t("seoSection")}</CardTitle>
            </CardHeader>
            <CardContent>
              <LocaleFieldTabs value={locale} onChange={setLocale}>
                {(loc) => (
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <Label>{t("metaTitle")}</Label>
                      <Input
                        value={settings.metaTitle[loc]}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            metaTitle: { ...settings.metaTitle, [loc]: e.target.value },
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>{t("metaDescription")}</Label>
                      <textarea
                        value={settings.metaDescription[loc]}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            metaDescription: { ...settings.metaDescription, [loc]: e.target.value },
                          })
                        }
                        rows={3}
                        className="w-full rounded-lg border border-input px-3 py-2 text-sm"
                      />
                      <p className="text-xs text-muted-foreground">{t("metaDescriptionHint")}</p>
                    </div>
                  </div>
                )}
              </LocaleFieldTabs>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t("listing")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label>{t("postsPerPage")}</Label>
                <Input
                  type="number"
                  min={3}
                  max={12}
                  value={settings.postsPerPage}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      postsPerPage: Number(e.target.value) || 6,
                    })
                  }
                />
              </div>
              <p className="text-xs text-muted-foreground">
                {t("listingHint")}
              </p>
            </CardContent>
          </Card>

          <Button onClick={handleSave} className="w-fit rounded-full bg-oboya-green">
            {t("save")}
          </Button>
          <EditorGuard dirty onSave={() => void handleSave()} />
        </div>
      </div>
    </Can>
  );
}
