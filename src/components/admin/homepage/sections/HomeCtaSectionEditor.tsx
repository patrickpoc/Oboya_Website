"use client";

import { useTranslations } from "next-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ImageField } from "@/components/admin/media/ImageField";
import { LocalizedInput, updateLocalizedField, type HomepageSectionEditorProps } from "../shared";

export function HomeCtaSectionEditor({ settings, setSettings, locale }: HomepageSectionEditorProps) {
  const t = useTranslations("admin.website.home");
  const tCommon = useTranslations("admin.common");
  const cta = settings.cta;

  const patch = (next: Partial<typeof cta>) =>
    setSettings((prev) => ({ ...prev, cta: { ...prev.cta, ...next } }));

  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <CardTitle>{t("sections.cta.title")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <LocalizedInput
          label={tCommon("title")}
          locale={locale}
          value={cta.title[locale]}
          onChange={(l, v) => patch({ title: updateLocalizedField(cta.title, l, v) })}
        />
        <LocalizedInput
          label={tCommon("description")}
          locale={locale}
          value={cta.description[locale]}
          onChange={(l, v) => patch({ description: updateLocalizedField(cta.description, l, v) })}
          multiline
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <LocalizedInput
            label={t("fields.ctaLabel")}
            locale={locale}
            value={cta.buttonLabel[locale]}
            onChange={(l, v) => patch({ buttonLabel: updateLocalizedField(cta.buttonLabel, l, v) })}
          />
          <div className="space-y-1.5">
            <Label>{t("fields.ctaLink")}</Label>
            <Input value={cta.href} onChange={(e) => patch({ href: e.target.value })} />
          </div>
        </div>
        <ImageField
          label={t("fields.ctaImage")}
          value={cta.image}
          onChange={(url) => patch({ image: url })}
        />
      </CardContent>
    </Card>
  );
}
