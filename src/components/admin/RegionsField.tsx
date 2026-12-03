"use client";

import { useCallback, useId } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  REGION_IDS,
  normalizeRegionSelection,
  regionLabel,
  type RegionSelection,
} from "@/lib/regions";

/** "All regions" toggle + checkbox group of the fixed regions. */
export function RegionsField({
  value,
  onChange,
}: {
  value: RegionSelection | undefined;
  onChange: (next: RegionSelection) => void;
}) {
  const t = useTranslations("admin.common.regions");
  const locale = useLocale();
  const uid = useId();
  const sel = normalizeRegionSelection(value);
  return (
    <div className="space-y-1.5" role="group" aria-labelledby={`${uid}-l`}>
      <Label id={`${uid}-l`}>{t("label")}</Label>
      <label className="flex items-center gap-2 text-sm font-medium">
        <Switch
          checked={sel.all}
          onCheckedChange={(on) =>
            onChange(on ? { all: true, ids: [] } : { all: false, ids: [...REGION_IDS] })
          }
        />
        {t("all")}
      </label>
      {sel.all ? null : (
        <div className="space-y-1 pl-1">
          {REGION_IDS.map((id) => (
            <label key={id} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={sel.ids.includes(id)}
                onCheckedChange={(on) => {
                  const ids = REGION_IDS.filter((r) => (r === id ? !!on : sel.ids.includes(r)));
                  // Unchecking the last region falls back to "All regions".
                  onChange(ids.length ? { all: false, ids } : { all: true, ids: [] });
                }}
              />
              {regionLabel(id, locale)}
            </label>
          ))}
        </div>
      )}
      <p className="text-xs text-muted-foreground">{t("hint")}</p>
    </div>
  );
}

/** Compact text for lists: "All regions" or comma-joined names. */
export function useRegionsSummary() {
  const t = useTranslations("admin.common.regions");
  const locale = useLocale();
  return useCallback(
    (value: RegionSelection | undefined) => {
      const sel = normalizeRegionSelection(value);
      return sel.all ? t("allShort") : sel.ids.map((id) => regionLabel(id, locale)).join(", ");
    },
    [t, locale],
  );
}
