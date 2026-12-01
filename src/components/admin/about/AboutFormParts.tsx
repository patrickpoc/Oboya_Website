"use client";

import { useId, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { CmsLocale, LocalizedString } from "@/lib/cms/types";

export const emptyLoc = (): LocalizedString => ({ en: "", "pt-BR": "", es: "", "zh-CN": "" });
export const newItemId = () => `item-${Math.random().toString(36).slice(2, 8)}`;

/** Immutable list helpers. */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  localeTag,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  localeTag?: CmsLocale;
}) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>
        {label}
        {localeTag ? <span className="text-muted-foreground"> ({localeTag})</span> : null}
      </Label>
      <Input id={id} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export function LocField({
  label,
  value,
  onChange,
  locale,
  multiline,
}: {
  label: string;
  value: LocalizedString | undefined;
  onChange: (v: LocalizedString) => void;
  locale: CmsLocale;
  multiline?: boolean;
}) {
  const id = useId();
  const current = { ...emptyLoc(), ...value };
  const set = (text: string) => onChange({ ...current, [locale]: text });
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>
        {label} <span className="text-muted-foreground">({locale})</span>
      </Label>
      {multiline ? (
        <Textarea id={id} rows={3} value={current[locale]} onChange={(e) => set(e.target.value)} />
      ) : (
        <Input id={id} value={current[locale]} onChange={(e) => set(e.target.value)} />
      )}
    </div>
  );
}

export function EnabledSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
}) {
  const id = useId();
  const t = useTranslations("admin.website.about.other");
  return (
    <div className="flex items-center justify-between gap-4 rounded-lg border px-3 py-2">
      <Label htmlFor={id}>{label ?? t("enabled")}</Label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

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

/** One repeatable row with reorder / remove buttons. */
export function ListItem({
  index,
  count,
  onMove,
  onRemove,
  children,
}: {
  index: number;
  count: number;
  onMove: (to: number) => void;
  onRemove: () => void;
  children: ReactNode;
}) {
  const t = useTranslations("admin.website.about.other");
  return (
    <div className="space-y-3 rounded-lg border p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">{t("item", { number: index + 1 })}</p>
        <div className="flex gap-1">
          <Button type="button" variant="outline" size="icon" aria-label={t("moveUp")} disabled={index === 0} onClick={() => onMove(index - 1)}>
            <ArrowUp className="size-4" />
          </Button>
          <Button type="button" variant="outline" size="icon" aria-label={t("moveDown")} disabled={index === count - 1} onClick={() => onMove(index + 1)}>
            <ArrowDown className="size-4" />
          </Button>
          <Button type="button" variant="outline" size="icon" aria-label={t("removeItem")} onClick={onRemove}>
            <Trash2 className="size-4" />
          </Button>
        </div>
      </div>
      {children}
    </div>
  );
}

export function AddButton({ onClick }: { onClick: () => void }) {
  const t = useTranslations("admin.website.about.other");
  return (
    <Button type="button" variant="outline" onClick={onClick}>
      <Plus className="mr-1 size-4" />
      {t("addItem")}
    </Button>
  );
}
