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
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { ImageField } from "@/components/admin/media/ImageField";
import { Switch } from "@/components/ui/switch";
import {
  CONTACT_PAGE_MAX_FILTERS,
  type ContactPageFilter,
  type ContactPageSettings,
  type ContactPageTextKey,
} from "@/lib/cms/repositories/contact-page-repository";
import { CONTACT_PAGE_GROUP_IDS, CONTACT_PAGE_GROUP_KEYS } from "@/lib/cms/repositories/contact-page-groups";
import type { CmsLocale } from "@/lib/cms/types";
import { Can } from "@/components/admin/permissions/Can";
import { AccessDenied } from "@/components/admin/permissions/AccessDenied";
import { usePendingApprovalNotice } from "@/components/admin/approvals/use-pending-approval-notice";
import { PendingChangeBanner } from "@/components/admin/approvals/PendingChangeBanner";

const TEXTAREA_KEYS = new Set<string>([
  "metaDescription", "heroDescription", "introTitle", "introBody", "introEmphasis", "success", "thanksBody", "marketingOptIn",
]);
const BLANK = { en: "", "pt-BR": "", es: "", "zh-CN": "" };

export default function ContactPageSettingsAdmin() {
  const t = useTranslations("admin.website.contactPage");
  const tCommon = useTranslations("admin.common");
  const [saved, setSaved] = useState<ContactPageSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [settings, setSettings] = useState<ContactPageSettings | null>(null);
  const [locale, setLocale] = useState<CmsLocale>("en");
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const notifyPending = usePendingApprovalNotice();

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const res = await fetch("/api/cms/contact-page?forEdit=1", { cache: "no-store" });
      if (!res.ok) throw new Error(tCommon("loadFailed"));
      const data = (await res.json()) as ContactPageSettings;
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
      const res = await fetch("/api/cms/contact-page", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...settings, baseUpdatedAt: settings.updatedAt || undefined }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => null)) as { error?: string } | null;
        if (isStaleResponse(res, err)) {
          showStaleDocumentToast(tCommon("staleDocument"), tCommon("reload"));
          return;
        }
        throw new Error(res.status === 400 && err?.error ? err.error : tCommon("saveFailed"));
      }
      const data = (await res.json().catch(() => null)) as (ContactPageSettings & { pendingApproval?: unknown }) | null;
      if (data && !notifyPending(data)) {
        const next = withoutApprovalMeta(data);
        setSettings(next);
        setSaved(next);
        toast.success(t("saved"));
      } else if (!data) toast.success(t("saved"));
    } catch (e) {
      toast.error(e instanceof Error && e.message !== tCommon("saveFailed") ? e.message : t("saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <FormSkeleton />;
  if (loadFailed || !settings) {
    return <ErrorState message={tCommon("editorLoadFailed")} onRetry={() => void load()} />;
  }

  const setText = (key: ContactPageTextKey, loc: CmsLocale, value: string) =>
    setSettings({ ...settings, [key]: { ...settings[key], [loc]: value } });
  const setFilters = (filters: ContactPageFilter[]) => setSettings({ ...settings, filters });
  const patchFilter = (i: number, patch: Partial<ContactPageFilter>) =>
    setFilters(settings.filters.map((f, n) => (n === i ? { ...f, ...patch } : f)));
  const moveFilter = (i: number, d: number) => {
    const next = [...settings.filters];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    setFilters(next);
  };

  const renderFilters = (loc: CmsLocale) => (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">{t("filters.hint")}</p>
      {settings.filters.map((f, i) => (
        <div key={f.id} className="space-y-2 rounded-md border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-xs text-muted-foreground">{t("filters.id")}: {f.id}</span>
            <div className="flex flex-wrap items-center gap-1">
              <label className="mr-2 flex items-center gap-2 text-xs">
                <Switch checked={f.enabled} onCheckedChange={(on) => patchFilter(i, { enabled: on })} />
                {t("filters.enabled")}
              </label>
              <Button type="button" variant="ghost" size="icon" aria-label={t("filters.moveUp")} disabled={i === 0} onClick={() => moveFilter(i, -1)}>
                <ArrowUp className="size-4" />
              </Button>
              <Button type="button" variant="ghost" size="icon" aria-label={t("filters.moveDown")} disabled={i === settings.filters.length - 1} onClick={() => moveFilter(i, 1)}>
                <ArrowDown className="size-4" />
              </Button>
              <Button type="button" variant="ghost" size="icon" aria-label={t("filters.remove")} onClick={() => setFilters(settings.filters.filter((_, n) => n !== i))}>
                <Trash2 className="size-4" />
              </Button>
            </div>
          </div>
          <Label htmlFor={`cpf-${f.id}-${loc}`}>{t("filters.label")}</Label>
          <Input
            id={`cpf-${f.id}-${loc}`}
            value={f.label[loc]}
            onChange={(e) => patchFilter(i, { label: { ...f.label, [loc]: e.target.value } })}
          />
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        disabled={settings.filters.length >= CONTACT_PAGE_MAX_FILTERS}
        onClick={() =>
          setFilters([
            ...settings.filters,
            { id: `region-${Date.now().toString(36)}`, label: { ...BLANK, en: t("filters.newLabel") }, enabled: true },
          ])
        }
      >
        <Plus className="mr-1 size-4" />
        {t("filters.add")}
      </Button>
    </div>
  );

  return (
    <Can module="website" action="edit" fallback={<AccessDenied />}>
      <div>
        <AdminPageHeader title={t("title")} description={t("description")} />

        <PendingChangeBanner entityType="contact_page" entityId="contact-page" />

        <div className="grid max-w-3xl gap-6">
          <p className="text-sm text-muted-foreground">{t("defaultHint")}</p>
          <LocaleFieldTabs value={locale} onChange={setLocale}>
            {(loc) => (
              <div className="grid gap-6">
                {CONTACT_PAGE_GROUP_IDS.map((group) => (
                  <Card key={group}>
                    <CardHeader>
                      <CardTitle>{t(`sections.${group}`)}</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {group === "intro" ? (
                        <ImageField label={t("images.introImage")} value={settings.introImage} optional onChange={(url) => setSettings({ ...settings, introImage: url })} />
                      ) : null}
                      {group === "form" ? (
                        <ImageField label={t("images.formImage")} value={settings.formImage} optional onChange={(url) => setSettings({ ...settings, formImage: url })} />
                      ) : null}
                      {group === "thanks" ? (
                        <ImageField label={t("images.thanksImage")} value={settings.thanksImage} optional onChange={(url) => setSettings({ ...settings, thanksImage: url })} />
                      ) : null}
                      {CONTACT_PAGE_GROUP_KEYS[group].map((key) => {
                        const id = `contact-page-${key}-${loc}`;
                        return (
                          <div key={key} className="space-y-1.5">
                            <Label htmlFor={id}>{t(`fields.${key}`)}</Label>
                            {TEXTAREA_KEYS.has(key) ? (
                              <Textarea id={id} rows={3} value={settings[key][loc]} onChange={(e) => setText(key, loc, e.target.value)} />
                            ) : (
                              <Input id={id} value={settings[key][loc]} onChange={(e) => setText(key, loc, e.target.value)} />
                            )}
                          </div>
                        );
                      })}
                      {group === "team" ? (
                        <div className="space-y-2">
                          <p className="text-sm font-semibold">{t("filters.title")}</p>
                          {renderFilters(loc)}
                        </div>
                      ) : null}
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
