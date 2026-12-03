"use client";

import { useId, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { sanitizeChromeHref, type ChromeLink } from "@/lib/cms/repositories/site-chrome-shared";
import type { CmsLocale, LocalizedString } from "@/lib/cms/types";

export function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}

export const newId = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 8)}`;

export const blankLocalizedValue = (): LocalizedString => ({ en: "", "pt-BR": "", es: "", "zh-CN": "" });

export function SectionCard({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  );
}

export function ToggleRow({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4 rounded-lg border px-3 py-2">
      <Label htmlFor={id}>{label}</Label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

export function LocalizedInput({
  label,
  value,
  locale,
  onChange,
  multiline,
}: {
  label: string;
  value: LocalizedString;
  locale: CmsLocale;
  onChange: (next: LocalizedString) => void;
  multiline?: boolean;
}) {
  const id = useId();
  const set = (v: string) => onChange({ ...value, [locale]: v });
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {multiline ? (
        <textarea
          id={id}
          rows={3}
          value={value[locale]}
          onChange={(e) => set(e.target.value)}
          className="w-full rounded-lg border border-input px-3 py-2 text-sm"
        />
      ) : (
        <Input id={id} value={value[locale]} onChange={(e) => set(e.target.value)} />
      )}
    </div>
  );
}

/** Row chrome: reorder, enable toggle and remove for one repeatable item. */
export function ItemRow({
  index,
  count,
  enabled,
  onEnabled,
  onMove,
  onRemove,
  children,
}: {
  index: number;
  count: number;
  enabled?: boolean;
  onEnabled?: (v: boolean) => void;
  onMove: (to: number) => void;
  onRemove: () => void;
  children: ReactNode;
}) {
  const t = useTranslations("admin.website.header.links");
  return (
    <div className="space-y-3 rounded-lg border p-3">
      <div className="flex flex-wrap items-center justify-end gap-1">
        {onEnabled ? (
          <label className="mr-auto flex items-center gap-2 text-xs text-muted-foreground">
            <Switch checked={enabled} onCheckedChange={onEnabled} />
            {t("enabled")}
          </label>
        ) : null}
        <Button type="button" variant="ghost" size="icon" aria-label={t("moveUp")} disabled={index === 0} onClick={() => onMove(index - 1)}>
          <ArrowUp className="size-4" />
        </Button>
        <Button type="button" variant="ghost" size="icon" aria-label={t("moveDown")} disabled={index === count - 1} onClick={() => onMove(index + 1)}>
          <ArrowDown className="size-4" />
        </Button>
        <Button type="button" variant="ghost" size="icon" aria-label={t("remove")} onClick={onRemove}>
          <Trash2 className="size-4" />
        </Button>
      </div>
      {children}
    </div>
  );
}

export function HrefInput({
  value,
  onChange,
  label,
  httpsOnly,
}: {
  value: string;
  onChange: (v: string) => void;
  label?: string;
  httpsOnly?: boolean;
}) {
  const t = useTranslations("admin.website.header.links");
  const id = useId();
  const invalid = value.trim() !== "" && !sanitizeChromeHref(value, { httpsOnly });
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label ?? t("href")}</Label>
      <Input id={id} value={value} aria-invalid={invalid} onChange={(e) => onChange(e.target.value)} placeholder={httpsOnly ? "https://" : "/about"} />
      <p className={invalid ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
        {invalid ? t("invalid") : httpsOnly ? t("httpsHint") : t("hrefHint")}
      </p>
    </div>
  );
}

/** Repeatable link list (label per locale + href + enabled) with add / remove / reorder. */
export function LinkListEditor({
  links,
  onChange,
  locale,
  idPrefix,
}: {
  links: ChromeLink[];
  onChange: (next: ChromeLink[]) => void;
  locale: CmsLocale;
  idPrefix: string;
}) {
  const t = useTranslations("admin.website.header.links");
  const update = (i: number, patch: Partial<ChromeLink>) =>
    onChange(links.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  return (
    <div className="space-y-3">
      {links.length === 0 ? <p className="text-sm text-muted-foreground">{t("empty")}</p> : null}
      {links.map((link, i) => (
        <ItemRow
          key={link.id}
          index={i}
          count={links.length}
          enabled={link.enabled}
          onEnabled={(enabled) => update(i, { enabled })}
          onMove={(to) => onChange(move(links, i, to))}
          onRemove={() => onChange(links.filter((_, idx) => idx !== i))}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <LocalizedInput label={t("label")} value={link.label} locale={locale} onChange={(label) => update(i, { label })} />
            <HrefInput value={link.href} onChange={(href) => update(i, { href })} />
          </div>
        </ItemRow>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="rounded-full"
        onClick={() => onChange([...links, { id: newId(idPrefix), label: blankLocalizedValue(), href: "/", enabled: true }])}
      >
        <Plus className="mr-1 size-4" />
        {t("add")}
      </Button>
    </div>
  );
}
