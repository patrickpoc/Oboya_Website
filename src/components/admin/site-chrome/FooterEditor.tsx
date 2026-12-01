"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/layout/AdminPageHeader";
import { EditorGuard, ErrorState, FormSkeleton } from "@/components/admin/common";
import { LocaleFieldTabs } from "@/components/admin/forms/LocaleFieldTabs";
import { Can } from "@/components/admin/permissions/Can";
import { AccessDenied } from "@/components/admin/permissions/AccessDenied";
import { PendingChangeBanner } from "@/components/admin/approvals/PendingChangeBanner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { FooterColumn, FooterOffice, FooterSettings, FooterSocial } from "@/lib/cms/repositories/footer-repository";
import { SOCIAL_NETWORKS, SOCIAL_NETWORK_IDS, type SocialNetwork } from "@/lib/cms/repositories/site-chrome-shared";
import type { CmsLocale } from "@/lib/cms/types";
import {
  blankLocalizedValue,
  HrefInput,
  ItemRow,
  LinkListEditor,
  LocalizedInput,
  move,
  newId,
  SectionCard,
  ToggleRow,
} from "./ChromeParts";
import { useChromeDocument } from "./useChromeDocument";

function Field({ label, value, onChange, type }: { label: string; value: string; onChange: (v: string) => void; type?: string }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <Input type={type} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export function FooterEditor() {
  const t = useTranslations("admin.website.footer");
  const tCommon = useTranslations("admin.common");
  const { settings, setSettings, loading, loadFailed, load, save, saving } = useChromeDocument<FooterSettings>(
    "/api/cms/site-footer",
    "admin.website.footer"
  );
  const [locale, setLocale] = useState<CmsLocale>("en");

  if (loading) return <FormSkeleton />;
  if (loadFailed || !settings) {
    return <ErrorState message={tCommon("editorLoadFailed")} onRetry={() => void load()} />;
  }
  const patch = (p: Partial<FooterSettings>) => setSettings({ ...settings, ...p });
  const edit = <T,>(list: T[], i: number, p: Partial<T>) => list.map((x, idx) => (idx === i ? { ...x, ...p } : x));
  const remove = <T,>(list: T[], i: number) => list.filter((_, idx) => idx !== i);
  const addButton = (label: string, onClick: () => void) => (
    <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={onClick}>
      <Plus className="mr-1 size-4" />
      {label}
    </Button>
  );

  return (
    <Can module="website" action="edit" fallback={<AccessDenied />}>
      <div>
        <AdminPageHeader title={t("title")} description={t("description")} />
        <PendingChangeBanner entityType="footer" entityId="site-footer" />
        <div className="grid max-w-3xl gap-6">
          <LocaleFieldTabs value={locale} onChange={setLocale}>
            {(loc) => (
              <div className="grid gap-6">
                <SectionCard title={t("brandSection")} note={t("brandHint")}>
                  <LocalizedInput label={t("tagline")} value={settings.tagline} locale={loc} onChange={(tagline) => patch({ tagline })} multiline />
                  <Field label={t("email")} type="email" value={settings.email} onChange={(email) => patch({ email })} />
                  <Field label={t("phone")} value={settings.phone} onChange={(phone) => patch({ phone })} />
                </SectionCard>

                <SectionCard title={t("socialSection")} note={t("socialHint")}>
                  {settings.social.map((s: FooterSocial, i) => (
                    <ItemRow
                      key={s.id}
                      index={i}
                      count={settings.social.length}
                      enabled={s.enabled}
                      onEnabled={(enabled) => patch({ social: edit(settings.social, i, { enabled }) })}
                      onMove={(to) => patch({ social: move(settings.social, i, to) })}
                      onRemove={() => patch({ social: remove(settings.social, i) })}
                    >
                      <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
                        <div className="space-y-1.5">
                          <Label>{t("network")}</Label>
                          <Select value={s.network} onValueChange={(v) => patch({ social: edit(settings.social, i, { network: v as SocialNetwork }) })}>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {SOCIAL_NETWORK_IDS.map((id) => (
                                <SelectItem key={id} value={id}>
                                  {SOCIAL_NETWORKS[id].label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <HrefInput label={t("socialUrl")} httpsOnly value={s.url} onChange={(url) => patch({ social: edit(settings.social, i, { url }) })} />
                      </div>
                    </ItemRow>
                  ))}
                  {addButton(t("addSocial"), () =>
                    patch({ social: [...settings.social, { id: newId("social"), network: "facebook", url: "https://", enabled: true }] })
                  )}
                </SectionCard>

                <SectionCard title={t("columnsSection")} note={t("columnsHint")}>
                  {settings.columns.map((c: FooterColumn, i) => (
                    <ItemRow
                      key={c.id}
                      index={i}
                      count={settings.columns.length}
                      enabled={c.enabled}
                      onEnabled={(enabled) => patch({ columns: edit(settings.columns, i, { enabled }) })}
                      onMove={(to) => patch({ columns: move(settings.columns, i, to) })}
                      onRemove={() => patch({ columns: remove(settings.columns, i) })}
                    >
                      <LocalizedInput label={t("columnTitle")} value={c.title} locale={loc} onChange={(title) => patch({ columns: edit(settings.columns, i, { title }) })} />
                      <LinkListEditor links={c.links} onChange={(links) => patch({ columns: edit(settings.columns, i, { links }) })} locale={loc} idPrefix={`${c.id}-link`} />
                    </ItemRow>
                  ))}
                  {addButton(t("addColumn"), () =>
                    patch({ columns: [...settings.columns, { id: newId("column"), title: blankLocalizedValue(), enabled: true, links: [] }] })
                  )}
                </SectionCard>

                <SectionCard title={t("officesSection")} note={t("officesHint")}>
                  {settings.offices.length === 0 ? <p className="text-sm text-muted-foreground">{t("officesEmpty")}</p> : null}
                  {settings.offices.map((o: FooterOffice, i) => (
                    <ItemRow
                      key={o.id}
                      index={i}
                      count={settings.offices.length}
                      enabled={o.enabled}
                      onEnabled={(enabled) => patch({ offices: edit(settings.offices, i, { enabled }) })}
                      onMove={(to) => patch({ offices: move(settings.offices, i, to) })}
                      onRemove={() => patch({ offices: remove(settings.offices, i) })}
                    >
                      <LocalizedInput label={t("officeName")} value={o.name} locale={loc} onChange={(name) => patch({ offices: edit(settings.offices, i, { name }) })} />
                      <LocalizedInput label={t("officeAddress")} value={o.address} locale={loc} multiline onChange={(address) => patch({ offices: edit(settings.offices, i, { address }) })} />
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field label={t("phone")} value={o.phone} onChange={(phone) => patch({ offices: edit(settings.offices, i, { phone }) })} />
                        <Field label={t("email")} type="email" value={o.email} onChange={(email) => patch({ offices: edit(settings.offices, i, { email }) })} />
                      </div>
                    </ItemRow>
                  ))}
                  {addButton(t("addOffice"), () =>
                    patch({
                      offices: [
                        ...settings.offices,
                        { id: newId("office"), name: blankLocalizedValue(), address: blankLocalizedValue(), phone: "", email: "", enabled: true },
                      ],
                    })
                  )}
                </SectionCard>

                <SectionCard title={t("legalSection")} note={t("legalHint")}>
                  <LinkListEditor links={settings.legalLinks} onChange={(legalLinks) => patch({ legalLinks })} locale={loc} idPrefix="legal" />
                  <ToggleRow label={t("cookieEnabled")} checked={settings.cookieSettings.enabled} onChange={(enabled) => patch({ cookieSettings: { ...settings.cookieSettings, enabled } })} />
                  <LocalizedInput label={t("cookieLabel")} value={settings.cookieSettings.label} locale={loc} onChange={(label) => patch({ cookieSettings: { ...settings.cookieSettings, label } })} />
                  <ToggleRow label={t("adminEnabled")} checked={settings.adminLogin.enabled} onChange={(enabled) => patch({ adminLogin: { ...settings.adminLogin, enabled } })} />
                  <LocalizedInput label={t("adminLabel")} value={settings.adminLogin.label} locale={loc} onChange={(label) => patch({ adminLogin: { ...settings.adminLogin, label } })} />
                </SectionCard>

                <SectionCard title={t("copyrightSection")} note={t("copyrightHint")}>
                  <Field label={t("companyName")} value={settings.companyName} onChange={(companyName) => patch({ companyName })} />
                  <LocalizedInput label={t("rights")} value={settings.rights} locale={loc} onChange={(rights) => patch({ rights })} />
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
