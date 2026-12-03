"use client";

import { useTranslations } from "next-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { HomepageSectionSlug } from "@/lib/cms/homepage-sections";
import {
  LocalizedInput,
  updateLocalizedField,
  type HomepageSectionEditorProps,
} from "../shared";

const VISIBILITY_SECTION_IDS = [
  "hero",
  "challenges",
  "capabilities",
  "businessSolutions",
  "testimonials",
  "partners",
] as const satisfies readonly HomepageSectionSlug[];

export function HomepageSettingsEditor({ settings, setSettings, locale }: HomepageSectionEditorProps) {
  const t = useTranslations("admin.website.home");

  const toggleSection = (id: (typeof VISIBILITY_SECTION_IDS)[number]) => {
    setSettings((prev) => ({
      ...prev,
      sections: {
        ...prev.sections,
        [id]: { enabled: !prev.sections[id].enabled },
      },
    }));
  };

  return (
    <div className="max-w-3xl space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>{t("fields.metaSection")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <LocalizedInput
            label={t("fields.metaTitle")}
            locale={locale}
            value={settings.meta.title[locale]}
            onChange={(l, v) =>
              setSettings((prev) => ({
                ...prev,
                meta: { ...prev.meta, title: updateLocalizedField(prev.meta.title, l, v) },
              }))
            }
          />
          <LocalizedInput
            label={t("fields.metaDescription")}
            locale={locale}
            value={settings.meta.description[locale]}
            onChange={(l, v) =>
              setSettings((prev) => ({
                ...prev,
                meta: {
                  ...prev.meta,
                  description: updateLocalizedField(prev.meta.description, l, v),
                },
              }))
            }
            multiline
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("sectionVisibility")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {VISIBILITY_SECTION_IDS.map((id) => (
            <div
              key={id}
              className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
            >
              <Label htmlFor={`section-${id}`}>{t(`sections.${id}.title`)}</Label>
              <Switch
                id={`section-${id}`}
                checked={settings.sections[id]?.enabled ?? true}
                onCheckedChange={() => toggleSection(id)}
              />
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("animations")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <Label htmlFor="animations-enabled">{t("animationsLabel")}</Label>
            <Switch
              id="animations-enabled"
              checked={settings.animations?.enabled ?? true}
              onCheckedChange={(checked) =>
                setSettings({
                  ...settings,
                  animations: { enabled: checked },
                })
              }
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
