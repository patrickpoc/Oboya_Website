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
  CAREERS_FILTER_KEYS,
  CAREERS_PAGE_DEFAULT_OPTION_LABELS,
  CAREERS_PAGE_MAX_LIST_ITEMS,
  type CareersPageListItem,
  type CareersPageListKey,
  type CareersPageSettings,
  type CareersPageTextKey,
} from "@/lib/cms/repositories/careers-page-repository";
import {
  CAREERS_PAGE_GROUP_IDS,
  CAREERS_PAGE_GROUP_KEYS,
  CAREERS_PAGE_GROUP_OPTIONS,
} from "@/lib/cms/repositories/careers-page-groups";
import type { CmsLocale } from "@/lib/cms/types";
import { Can } from "@/components/admin/permissions/Can";
import { AccessDenied } from "@/components/admin/permissions/AccessDenied";
import { usePendingApprovalNotice } from "@/components/admin/approvals/use-pending-approval-notice";
import { PendingChangeBanner } from "@/components/admin/approvals/PendingChangeBanner";

const TEXTAREA_KEYS = new Set<string>([
  "introTitle", "whyP1", "whyP2", "metaListDescription", "detailApplyDescription", "notFoundDescription",
  "applySubtitle", "applyTalentPoolSubtitle", "successDescription", "successTalentPoolNote",
  "thanksGenericLine", "thanksTalentPoolLine", "thanksPrivacy", "emptyDescription", "loadError",
]);

const GROUP_LISTS: Partial<Record<(typeof CAREERS_PAGE_GROUP_IDS)[number], CareersPageListKey[]>> = {
  why: ["benefits"],
  apply: ["processSteps"],
  thanks: ["thanksSteps"],
};


export default function CareersPageSettingsAdmin() {
  const t = useTranslations("admin.careers.pageSettings");
  const tCommon = useTranslations("admin.common");
  const [saved, setSaved] = useState<CareersPageSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [settings, setSettings] = useState<CareersPageSettings | null>(null);
  const [locale, setLocale] = useState<CmsLocale>("en");
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const notifyPending = usePendingApprovalNotice();

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const res = await fetch("/api/cms/careers-page?forEdit=1", { cache: "no-store" });
      if (!res.ok) throw new Error(tCommon("loadFailed"));
      const data = (await res.json()) as CareersPageSettings;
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
      const res = await fetch("/api/cms/careers-page", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...settings, baseUpdatedAt: settings.updatedAt || undefined }),
      });
      const data = (await res.json().catch(() => null)) as (CareersPageSettings & { pendingApproval?: unknown }) | null;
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

  const setText = (key: CareersPageTextKey, loc: CmsLocale, value: string) =>
    setSettings({ ...settings, [key]: { ...settings[key], [loc]: value } });
  const setList = (key: CareersPageListKey, items: CareersPageListItem[]) =>
    setSettings({ ...settings, [key]: items });
  const setOption = (group: string, id: string, loc: CmsLocale, value: string) =>
    setSettings({
      ...settings,
      optionLabels: {
        ...settings.optionLabels,
        [group]: {
          ...settings.optionLabels[group as keyof typeof settings.optionLabels],
          [id]: { ...settings.optionLabels[group as keyof typeof settings.optionLabels][id], [loc]: value },
        },
      },
    });

  const renderList = (key: CareersPageListKey, loc: CmsLocale) => {
    const items = settings[key];
    const move = (i: number, d: number) => {
      const next = [...items];
      [next[i], next[i + d]] = [next[i + d], next[i]];
      setList(key, next);
    };
    const patch = (i: number, field: "title" | "description", value: string) =>
      setList(key, items.map((it, n) => (n === i ? { ...it, [field]: { ...it[field], [loc]: value } } : it)));
    return (
      <div key={key} className="space-y-3">
        <p className="text-sm font-semibold">{t(`lists.${key}`)}</p>
        {items.map((item, i) => (
          <div key={item.id} className="space-y-2 rounded-md border p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">{t("lists.item", { n: i + 1 })}</span>
              <div className="flex gap-1">
                <Button type="button" variant="ghost" size="icon" aria-label={t("lists.moveUp")} disabled={i === 0} onClick={() => move(i, -1)}>
                  <ArrowUp className="size-4" />
                </Button>
                <Button type="button" variant="ghost" size="icon" aria-label={t("lists.moveDown")} disabled={i === items.length - 1} onClick={() => move(i, 1)}>
                  <ArrowDown className="size-4" />
                </Button>
                <Button type="button" variant="ghost" size="icon" aria-label={t("lists.remove")} onClick={() => setList(key, items.filter((_, n) => n !== i))}>
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </div>
            <Label htmlFor={`cp-${key}-${item.id}-t-${loc}`}>{t("lists.itemTitle")}</Label>
            <Input id={`cp-${key}-${item.id}-t-${loc}`} value={item.title[loc]} onChange={(e) => patch(i, "title", e.target.value)} />
            <Label htmlFor={`cp-${key}-${item.id}-d-${loc}`}>{t("lists.itemDescription")}</Label>
            <Textarea id={`cp-${key}-${item.id}-d-${loc}`} rows={2} value={item.description[loc]} onChange={(e) => patch(i, "description", e.target.value)} />
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          disabled={items.length >= CAREERS_PAGE_MAX_LIST_ITEMS}
          onClick={() =>
            setList(key, [
              ...items,
              {
                id: `i${Date.now().toString(36)}`,
                title: { en: "", "pt-BR": "", es: "", "zh-CN": "" },
                description: { en: "", "pt-BR": "", es: "", "zh-CN": "" },
              },
            ])
          }
        >
          <Plus className="mr-1 size-4" />
          {t("lists.add")}
        </Button>
      </div>
    );
  };

  return (
    <Can module="careers" action="edit" fallback={<AccessDenied />}>
      <div>
        <AdminPageHeader title={t("title")} description={t("description")} />

        <PendingChangeBanner entityType="careers_page" entityId="careers-page" />

        <div className="grid max-w-3xl gap-6">
          <p className="text-sm text-muted-foreground">{t("defaultHint")}</p>
          <LocaleFieldTabs value={locale} onChange={setLocale}>
            {(loc) => (
              <div className="grid gap-6">
                {CAREERS_PAGE_GROUP_IDS.map((group) => (
                  <Card key={group}>
                    <CardHeader>
                      <CardTitle>{t(`sections.${group}`)}</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {group === "filters" ? (
                        <>
                          <p className="text-xs text-muted-foreground">{t("filtersHint")}</p>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {/* Country / department / employment type / experience level: Careers -> Filters & options. */}
                            {CAREERS_FILTER_KEYS.filter((fk) => fk === "salary").map((fk) => (
                              <label key={fk} className="flex items-center gap-2 text-sm">
                                <Switch
                                  checked={settings.filtersEnabled[fk]}
                                  onCheckedChange={(on) =>
                                    setSettings({ ...settings, filtersEnabled: { ...settings.filtersEnabled, [fk]: on } })
                                  }
                                />
                                {t(`filterToggles.${fk}`)}
                              </label>
                            ))}
                          </div>
                        </>
                      ) : null}
                      {group === "why" ? (
                        <ImageField
                          label={t("photo")}
                          value={settings.photoUrl}
                          optional
                          onChange={(url) => setSettings({ ...settings, photoUrl: url })}
                        />
                      ) : null}
                      {(CAREERS_PAGE_GROUP_KEYS[group] as CareersPageTextKey[]).map((key) => {
                        const id = `careers-page-${key}-${loc}`;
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
                      {(GROUP_LISTS[group] ?? []).map((lk) => renderList(lk, loc))}
                      {(CAREERS_PAGE_GROUP_OPTIONS[group] ?? []).map((og) => (
                        <div key={og} className="space-y-3">
                          <p className="text-sm font-semibold">{t(`optionGroups.${og}`)}</p>
                          {Object.keys(CAREERS_PAGE_DEFAULT_OPTION_LABELS[og]).map((oid) => {
                            const id = `careers-page-opt-${og}-${oid}-${loc}`;
                            const group = settings.optionLabels[og] as Record<string, CareersPageSettings["introTitle"]>;
                            return (
                              <div key={oid} className="space-y-1.5">
                                <Label htmlFor={id} className="text-xs text-muted-foreground">{oid}</Label>
                                <Input id={id} value={group[oid][loc]} onChange={(e) => setOption(og, oid, loc, e.target.value)} />
                              </div>
                            );
                          })}
                        </div>
                      ))}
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
