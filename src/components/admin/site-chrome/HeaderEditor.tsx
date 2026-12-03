"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { AdminPageHeader } from "@/components/admin/layout/AdminPageHeader";
import { EditorGuard, ErrorState, FormSkeleton } from "@/components/admin/common";
import { LocaleFieldTabs } from "@/components/admin/forms/LocaleFieldTabs";
import { ImageField } from "@/components/admin/media/ImageField";
import { Can } from "@/components/admin/permissions/Can";
import { AccessDenied } from "@/components/admin/permissions/AccessDenied";
import { PendingChangeBanner } from "@/components/admin/approvals/PendingChangeBanner";
import { Button } from "@/components/ui/button";
import type { HeaderSettings } from "@/lib/cms/repositories/header-repository";
import type { CmsLocale } from "@/lib/cms/types";
import { HrefInput, LinkListEditor, LocalizedInput, SectionCard, ToggleRow } from "./ChromeParts";
import { useChromeDocument } from "./useChromeDocument";

export function HeaderEditor() {
  const t = useTranslations("admin.website.header");
  const tCommon = useTranslations("admin.common");
  const { settings, setSettings, loading, loadFailed, load, save, saving } = useChromeDocument<HeaderSettings>(
    "/api/cms/site-header",
    "admin.website.header"
  );
  const [locale, setLocale] = useState<CmsLocale>("en");

  if (loading) return <FormSkeleton />;
  if (loadFailed || !settings) {
    return <ErrorState message={tCommon("editorLoadFailed")} onRetry={() => void load()} />;
  }
  const patch = (p: Partial<HeaderSettings>) => setSettings({ ...settings, ...p });

  return (
    <Can module="website" action="edit" fallback={<AccessDenied />}>
      <div>
        <AdminPageHeader title={t("title")} description={t("description")} />
        <PendingChangeBanner entityType="header" entityId="site-header" />
        <div className="grid max-w-3xl gap-6">
          <LocaleFieldTabs value={locale} onChange={setLocale}>
            {(loc) => (
              <div className="grid gap-6">
                <SectionCard title={t("logoSection")} note={t("logoHint")}>
                  <ImageField label={t("logoImage")} value={settings.logoImage} onChange={(logoImage) => patch({ logoImage })} optional />
                </SectionCard>

                <SectionCard title={t("menuLinks")} note={t("menuLinksHint")}>
                  <LinkListEditor links={settings.menuLinks} onChange={(menuLinks) => patch({ menuLinks })} locale={loc} idPrefix="menu" />
                </SectionCard>

                <SectionCard title={t("ctaSection")} note={t("ctaHint")}>
                  <ToggleRow
                    label={t("ctaEnabled")}
                    checked={settings.cta.enabled}
                    onChange={(enabled) => patch({ cta: { ...settings.cta, enabled } })}
                  />
                  <LocalizedInput label={t("ctaLabel")} value={settings.cta.label} locale={loc} onChange={(label) => patch({ cta: { ...settings.cta, label } })} />
                  <LocalizedInput label={t("ctaShortLabel")} value={settings.cta.shortLabel} locale={loc} onChange={(shortLabel) => patch({ cta: { ...settings.cta, shortLabel } })} />
                  <HrefInput value={settings.cta.href} onChange={(href) => patch({ cta: { ...settings.cta, href } })} />
                </SectionCard>

                <SectionCard title={t("shopCtaSection")} note={t("shopCtaHint")}>
                  <ToggleRow
                    label={t("ctaEnabled")}
                    checked={settings.shopCta.enabled}
                    onChange={(enabled) => patch({ shopCta: { ...settings.shopCta, enabled } })}
                  />
                  <LocalizedInput label={t("ctaLabel")} value={settings.shopCta.label} locale={loc} onChange={(label) => patch({ shopCta: { ...settings.shopCta, label } })} />
                  <LocalizedInput label={t("ctaShortLabel")} value={settings.shopCta.shortLabel} locale={loc} onChange={(shortLabel) => patch({ shopCta: { ...settings.shopCta, shortLabel } })} />
                  <HrefInput value={settings.shopCta.href} onChange={(href) => patch({ shopCta: { ...settings.shopCta, href } })} />
                </SectionCard>

                <SectionCard title={t("languageSection")}>
                  <ToggleRow label={t("languageSwitcher")} checked={settings.showLanguageSwitcher} onChange={(showLanguageSwitcher) => patch({ showLanguageSwitcher })} />
                </SectionCard>
              </div>
            )}
          </LocaleFieldTabs>

          <Button onClick={() => void save()} disabled={saving} className="w-fit rounded-full bg-oboya-green">
            {t("save")}
          </Button>
          <EditorGuard dirty onSave={() => void save()} />
        </div>
      </div>
    </Can>
  );
}
