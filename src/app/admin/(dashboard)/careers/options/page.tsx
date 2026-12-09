"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/layout/AdminPageHeader";
import { EditorGuard, ErrorState, FormSkeleton } from "@/components/admin/common";
import { Can } from "@/components/admin/permissions/Can";
import { AccessDenied } from "@/components/admin/permissions/AccessDenied";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  CAREERS_OPTION_LIST_KEYS,
  CAREERS_OPTIONS_MAX_ITEMS,
  isValidOptionId,
  toOptionId,
  type CareersOptionItem,
  type CareersOptionListKey,
  type CareersOptions,
} from "@/lib/cms/careers/options";
import { WORLD_COUNTRIES } from "@/lib/contact/world-countries";
import type { CmsLocale } from "@/lib/cms/types";

const LOCALES: CmsLocale[] = ["en", "pt-BR", "es", "zh-CN"];
const SELECT = "h-8 rounded-lg border border-input bg-white px-2.5 text-sm";
type Usage = Record<CareersOptionListKey, Record<string, number>>;

export default function CareersOptionsAdmin() {
  const t = useTranslations("admin.careers.options");
  const tCommon = useTranslations("admin.common");
  const [saved, setSaved] = useState<CareersOptions | null>(null);
  const [options, setOptions] = useState<CareersOptions | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [drafts, setDrafts] = useState<Record<CareersOptionListKey, string>>({
    country: "",
    department: "",
    employmentType: "",
    seniority: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const res = await fetch("/api/cms/careers/options", { cache: "no-store" });
      if (!res.ok) throw new Error("load");
      const data = (await res.json()) as { options: CareersOptions; usage: Usage };
      setOptions(data.options);
      setSaved(data.options);
      setUsage(data.usage);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount; the loader sets loading state before awaiting the API
    void load();
  }, [load]);

  const dirty = useMemo(
    () => options !== null && saved !== null && JSON.stringify(options) !== JSON.stringify(saved),
    [options, saved]
  );

  const handleSave = async () => {
    if (!options || saving) return;
    setSaving(true);
    try {
      const res = await fetch("/api/cms/careers/options", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ options }),
      });
      const data = (await res.json().catch(() => null)) as
        | { options?: CareersOptions; error?: string; blocked?: Array<{ list: string; id: string }> }
        | null;
      if (res.status === 409 && data?.error === "optionInUse") {
        toast.error(t("inUseError", { ids: (data.blocked ?? []).map((b) => b.id).join(", ") }));
        return;
      }
      if (!res.ok || !data?.options) throw new Error("save");
      setOptions(data.options);
      setSaved(data.options);
      toast.success(t("saved"));
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <FormSkeleton />;
  if (loadFailed || !options || !usage) {
    return <ErrorState message={tCommon("editorLoadFailed")} onRetry={() => void load()} />;
  }

  const setList = (key: CareersOptionListKey, items: CareersOptionItem[]) =>
    setOptions({ ...options, lists: { ...options.lists, [key]: items } });
  const countryName = (code: string) => WORLD_COUNTRIES.find((c) => c.code === code)?.name ?? code;

  const addItem = (key: CareersOptionListKey) => {
    const raw = drafts[key];
    const items = options.lists[key];
    const id = toOptionId(key, raw);
    if (!id || !isValidOptionId(key, id)) return toast.error(t("invalidId"));
    if (items.some((i) => i.id === id)) return toast.error(t("duplicateId"));
    const label = { en: "", "pt-BR": "", es: "", "zh-CN": "" };
    if (key !== "country") label.en = raw.trim().slice(0, 120);
    setList(key, [...items, { id, label, hidden: false }]);
    setDrafts({ ...drafts, [key]: "" });
  };

  const renderList = (key: CareersOptionListKey) => {
    const items = options.lists[key];
    const used = usage[key] ?? {};
    const move = (i: number, dir: -1 | 1) => {
      const next = [...items];
      [next[i], next[i + dir]] = [next[i + dir], next[i]];
      setList(key, next);
    };
    const patch = (i: number, item: Partial<CareersOptionItem>) =>
      setList(key, items.map((it, n) => (n === i ? { ...it, ...item } : it)));
    const takenCountries = new Set(items.map((i) => i.id));

    return (
      <Card key={key}>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <CardTitle>{t(`lists.${key}`)}</CardTitle>
          <label className="flex items-center gap-2 text-sm">
            <Switch
              checked={options.filters[key]}
              onCheckedChange={(on) => setOptions({ ...options, filters: { ...options.filters, [key]: on } })}
            />
            {t("showFilter")}
          </label>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-xs text-muted-foreground">{key === "country" ? t("countryHint") : t("labelHint")}</p>
          {items.length === 0 ? <p className="text-sm text-muted-foreground">{t("empty")}</p> : null}
          {items.map((item, i) => {
            const count = used[item.id] ?? 0;
            return (
              <div
                key={item.id}
                className={`space-y-2 rounded-lg border border-border/60 p-3 ${item.hidden ? "bg-oboya-soft-white opacity-70" : ""}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm">
                    <span className="font-medium text-oboya-blue-dark">
                      {key === "country" ? `${countryName(item.id)} (${item.id})` : item.label.en || item.id}
                    </span>
                    <code className="ml-2 text-xs text-muted-foreground">{key === "country" ? "" : item.id}</code>
                    {item.hidden ? <span className="ml-2 text-xs text-oboya-orange">{t("hiddenBadge")}</span> : null}
                    <span className="ml-2 text-xs text-muted-foreground">{t("usedBy", { count })}</span>
                  </div>
                  <div className="flex gap-1">
                    <Button type="button" variant="ghost" size="icon" aria-label={t("moveUp")} disabled={i === 0} onClick={() => move(i, -1)}>
                      <ArrowUp className="size-4" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" aria-label={t("moveDown")} disabled={i === items.length - 1} onClick={() => move(i, 1)}>
                      <ArrowDown className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={item.hidden ? t("show") : t("hide")}
                      title={item.hidden ? t("show") : t("hide")}
                      onClick={() => patch(i, { hidden: !item.hidden })}
                    >
                      {item.hidden ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={t("delete")}
                      title={count > 0 ? t("deleteBlocked", { count }) : t("delete")}
                      disabled={count > 0}
                      onClick={() => setList(key, items.filter((_, n) => n !== i))}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {LOCALES.map((loc) => (
                    <label key={loc} className="space-y-1 text-xs">
                      <span className="text-muted-foreground">{loc}</span>
                      <Input
                        value={item.label[loc]}
                        maxLength={120}
                        placeholder={key === "country" ? countryName(item.id) : loc === "en" ? "" : item.label.en}
                        onChange={(e) => patch(i, { label: { ...item.label, [loc]: e.target.value } })}
                      />
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {key === "country" ? (
              <select
                className={SELECT}
                aria-label={t("addCountry")}
                value={drafts.country}
                onChange={(e) => setDrafts({ ...drafts, country: e.target.value })}
              >
                <option value="">{t("addCountry")}</option>
                {WORLD_COUNTRIES.filter((c) => !takenCountries.has(c.code)).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </select>
            ) : (
              <Input
                className="max-w-xs"
                aria-label={t("newLabel")}
                placeholder={t("newLabel")}
                value={drafts[key]}
                maxLength={120}
                onChange={(e) => setDrafts({ ...drafts, [key]: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addItem(key);
                  }
                }}
              />
            )}
            <Button
              type="button"
              variant="outline"
              disabled={!drafts[key].trim() || items.length >= CAREERS_OPTIONS_MAX_ITEMS}
              onClick={() => addItem(key)}
            >
              <Plus className="mr-1 size-4" />
              {t("add")}
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  };

  return (
    <Can module="careers" action="edit" fallback={<AccessDenied />}>
      <div>
        <AdminPageHeader title={t("title")} description={t("description")} />
        <div className="grid max-w-4xl gap-6">
          {CAREERS_OPTION_LIST_KEYS.map(renderList)}
          <Button onClick={() => void handleSave()} disabled={saving || !dirty} className="w-fit rounded-full bg-oboya-green">
            {saving ? tCommon("saving") : t("save")}
          </Button>
          <EditorGuard
            dirty={dirty}
            saving={saving}
            onSave={() => void handleSave()}
            onDiscard={() => saved && setOptions(saved)}
            saveLabel={t("save")}
          />
        </div>
      </div>
    </Can>
  );
}
