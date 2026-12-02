"use client";

import { useTranslations } from "next-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type {
  AboutImpactStatIcon,
  AboutPageSettings,
} from "@/lib/cms/repositories/about-page-repository";
import type { CmsLocale } from "@/lib/cms/types";
import type { Dispatch, SetStateAction } from "react";

const ICON_OPTIONS: AboutImpactStatIcon[] = [
  "globe",
  "factory",
  "building",
  "users",
  "handshake",
  "package",
  "calendar",
];

export type AboutSectionEditorProps = {
  settings: AboutPageSettings;
  setSettings: Dispatch<SetStateAction<AboutPageSettings>>;
  locale: CmsLocale;
};

function LocalizedField({
  label,
  value,
  locale,
  onChange,
  multiline,
}: {
  label: string;
  value: string;
  locale: CmsLocale;
  onChange: (value: string) => void;
  multiline?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <Label>
        {label}{" "}
        <span className="text-muted-foreground">({locale})</span>
      </Label>
      {multiline ? (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={3}
          className="w-full rounded-lg border border-input px-3 py-2 text-sm"
        />
      ) : (
        <Input value={value} onChange={(e) => onChange(e.target.value)} />
      )}
    </div>
  );
}

export function ImpactSectionEditor({
  settings,
  setSettings,
  locale,
}: AboutSectionEditorProps) {
  const t = useTranslations("admin.website.about");
  const tCommon = useTranslations("admin.common");
  const impact = settings.impact;

  const updateStat = (
    index: number,
    patch: Partial<(typeof impact.stats)[number]>
  ) => {
    const stats = impact.stats.map((stat, i) =>
      i === index ? { ...stat, ...patch } : stat
    );
    setSettings({
      ...settings,
      impact: { ...impact, stats },
    });
  };

  return (
    <Card className="max-w-4xl">
      <CardHeader>
        <CardTitle>{t("impactTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="flex items-center justify-between gap-4 rounded-lg border px-3 py-2">
          <Label htmlFor="impact-enabled">{t("fields.sectionEnabled")}</Label>
          <Switch
            id="impact-enabled"
            checked={settings.sections.impact.enabled}
            onCheckedChange={(checked) =>
              setSettings({
                ...settings,
                sections: {
                  ...settings.sections,
                  impact: { enabled: checked },
                },
              })
            }
          />
        </div>

        <LocalizedField
          label={tCommon("title")}
          locale={locale}
          value={impact.title[locale] ?? ""}
          onChange={(v) =>
            setSettings({
              ...settings,
              impact: {
                ...impact,
                title: { ...impact.title, [locale]: v },
              },
            })
          }
        />
        <LocalizedField
          label={t("fields.impactEyebrow")}
          locale={locale}
          value={impact.eyebrow?.[locale] ?? ""}
          onChange={(v) =>
            setSettings({
              ...settings,
              impact: {
                ...impact,
                eyebrow: {
                  en: "",
                  "pt-BR": "",
                  es: "",
                  "zh-CN": "",
                  ...impact.eyebrow,
                  [locale]: v,
                },
              },
            })
          }
        />
        <LocalizedField
          label={tCommon("description")}
          locale={locale}
          multiline
          value={impact.description[locale] ?? ""}
          onChange={(v) =>
            setSettings({
              ...settings,
              impact: {
                ...impact,
                description: { ...impact.description, [locale]: v },
              },
            })
          }
        />

        <p className="text-xs text-muted-foreground">
          {t("pendingMetricsHint")}
        </p>

        {impact.stats.map((stat, index) => (
          <div key={stat.id} className="space-y-3 rounded-lg border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium capitalize">{stat.id}</p>
              <div className="flex items-center gap-2">
                <Label htmlFor={`pending-${stat.id}`} className="text-xs">
                  {t("fields.pending")}
                </Label>
                <Switch
                  id={`pending-${stat.id}`}
                  checked={stat.pending === true}
                  onCheckedChange={(checked) =>
                    updateStat(index, { pending: checked })
                  }
                />
              </div>
            </div>

            <LocalizedField
              label={tCommon("label")}
              locale={locale}
              value={stat.label[locale] ?? ""}
              onChange={(v) =>
                updateStat(index, {
                  label: { ...stat.label, [locale]: v },
                })
              }
            />

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>{tCommon("value")}</Label>
                <Input
                  type="number"
                  value={stat.value}
                  disabled={stat.pending === true}
                  onChange={(e) =>
                    updateStat(index, { value: Number(e.target.value) || 0 })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>{tCommon("suffix")}</Label>
                <Input
                  value={stat.suffix}
                  disabled={stat.pending === true}
                  onChange={(e) =>
                    updateStat(index, { suffix: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>{tCommon("icon")}</Label>
                <select
                  value={stat.icon}
                  onChange={(e) =>
                    updateStat(index, {
                      icon: e.target.value as AboutImpactStatIcon,
                    })
                  }
                  className="w-full rounded-lg border border-input px-3 py-2 text-sm"
                >
                  {ICON_OPTIONS.map((icon) => (
                    <option key={icon} value={icon}>
                      {icon}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
