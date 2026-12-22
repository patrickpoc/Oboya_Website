"use client";

import { showStaleDocumentToast } from "@/components/admin/stale-document-toast";
import { isStaleResponse } from "@/lib/cms/stale-document";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/layout/AdminPageHeader";
import { EditorGuard, ErrorState, FormSkeleton } from "@/components/admin/common";
import { LocaleFieldTabs } from "@/components/admin/forms/LocaleFieldTabs";
import { ImageField } from "@/components/admin/media/ImageField";
import { RelatedContentPicker } from "@/components/admin/solutions/RelatedContentPicker";
import { Can } from "@/components/admin/permissions/Can";
import { AccessDenied } from "@/components/admin/permissions/AccessDenied";
import { usePendingApprovalNotice } from "@/components/admin/approvals/use-pending-approval-notice";
import { PendingChangeBanner } from "@/components/admin/approvals/PendingChangeBanner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { withoutApprovalMeta } from "@/lib/cms/approvals/client";
import { OBOYA_TERRA_MAX_RELATED, OBOYA_TERRA_MAX_WHY_ITEMS } from "@/lib/cms/repositories/oboya-terra-repository";
import type {
  OboyaTerraBlock,
  OboyaTerraSettings,
  OboyaTerraShopTarget,
  OboyaTerraWhyItem,
} from "@/lib/cms/repositories/oboya-terra-repository";
import type { CmsLocale, LocalizedString } from "@/lib/cms/types";
import type { ShopCategory } from "@/lib/shop/types";
import { normalizeCategories } from "@/lib/shop/filter-groups";

const MAX_BLOCKS = 12;
const SELECT_CLASS = "h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm";

function LocField({
  label,
  value,
  locale,
  onChange,
  multiline,
  hint,
}: {
  label: string;
  value: LocalizedString;
  locale: CmsLocale;
  onChange: (next: LocalizedString) => void;
  multiline?: boolean;
  hint?: string;
}) {
  const set = (v: string) => onChange({ ...value, [locale]: v });
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      {multiline ? (
        <Textarea rows={4} value={value[locale]} onChange={(e) => set(e.target.value)} />
      ) : (
        <Input value={value[locale]} onChange={(e) => set(e.target.value)} />
      )}
    </div>
  );
}

function ShopTargetFields({
  value,
  onChange,
  categories,
}: {
  value: OboyaTerraShopTarget;
  onChange: (next: OboyaTerraShopTarget) => void;
  categories: ShopCategory[];
}) {
  const t = useTranslations("admin.website.oboyaTerra");
  const subcategories = categories.find((c) => c.id === value.categoryId)?.subcategories ?? [];
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label>{t("category")}</Label>
        <select
          className={SELECT_CLASS}
          value={value.categoryId ?? ""}
          onChange={(e) => onChange(e.target.value ? { categoryId: e.target.value } : {})}
        >
          <option value="">{t("anyCategory")}</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label>{t("subcategory")}</Label>
        <select
          className={SELECT_CLASS}
          value={value.subcategoryId ?? ""}
          disabled={!value.categoryId}
          onChange={(e) =>
            onChange({
              categoryId: value.categoryId,
              ...(e.target.value ? { subcategoryId: e.target.value } : {}),
            })
          }
        >
          <option value="">{t("anySubcategory")}</option>
          {subcategories.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

export default function OboyaTerraAdmin() {
  const t = useTranslations("admin.website.oboyaTerra");
  const tRelated = useTranslations("admin.website.solutions.related");
  const tCommon = useTranslations("admin.common");
  const [settings, setSettings] = useState<OboyaTerraSettings | null>(null);
  const [categories, setCategories] = useState<ShopCategory[]>([]);
  const [locale, setLocale] = useState<CmsLocale>("en");
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const notifyPending = usePendingApprovalNotice();

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const [res, filtersRes] = await Promise.all([
        fetch("/api/cms/oboya-terra?forEdit=1", { cache: "no-store" }),
        fetch("/api/cms/marketplace/filters", { cache: "no-store" }),
      ]);
      if (!res.ok) throw new Error(tCommon("loadFailed"));
      setSettings(await res.json());
      if (filtersRes.ok) {
        const filters = (await filtersRes.json()) as { categories?: ShopCategory[] };
        setCategories(normalizeCategories(filters.categories ?? []));
      }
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

  const handleSave = async () => {
    if (!settings) return;
    try {
      const res = await fetch("/api/cms/oboya-terra", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...settings, baseUpdatedAt: settings.updatedAt || undefined }),
      });
      const data = await res.json().catch(() => null);
      if (isStaleResponse(res, data)) {
        showStaleDocumentToast(tCommon("staleDocument"), tCommon("reload"));
        return;
      }
      if (!res.ok) throw new Error(tCommon("saveFailed"));
      if (data) setSettings(withoutApprovalMeta(data));
      if (!notifyPending(data)) toast.success(t("saved"));
    } catch {
      toast.error(t("saveFailed"));
    }
  };

  if (loading) return <FormSkeleton />;
  if (loadFailed || !settings) {
    return <ErrorState message={tCommon("editorLoadFailed")} onRetry={() => void load()} />;
  }

  const updateBlock = (index: number, patch: Partial<OboyaTerraBlock>) =>
    setSettings({
      ...settings,
      blocks: settings.blocks.map((b, i) => (i === index ? { ...b, ...patch } : b)),
    });

  const emptyLoc = (): LocalizedString => ({ "en": "", "pt-BR": "", "es": "", "zh-CN": "" });
  const updateWhy = (index: number, patch: Partial<OboyaTerraWhyItem>) =>
    setSettings({
      ...settings,
      why: {
        ...settings.why,
        items: settings.why.items.map((it, i) => (i === index ? { ...it, ...patch } : it)),
      },
    });
  const moveWhy = (index: number, delta: number) => {
    const items = [...settings.why.items];
    const [item] = items.splice(index, 1);
    items.splice(index + delta, 0, item);
    setSettings({ ...settings, why: { ...settings.why, items } });
  };

  const move = (index: number, delta: number) => {
    const blocks = [...settings.blocks];
    const [item] = blocks.splice(index, 1);
    blocks.splice(index + delta, 0, item);
    setSettings({ ...settings, blocks });
  };

  const addBlock = () => {
    const empty = { "en": "", "pt-BR": "", "es": "", "zh-CN": "" };
    setSettings({
      ...settings,
      blocks: [
        ...settings.blocks,
        {
          id: `block-${Date.now().toString(36)}`,
          title: { ...empty },
          description: { ...empty },
          image: "",
          shop: {},
        },
      ],
    });
  };

  return (
    <Can module="website" action="edit" fallback={<AccessDenied />}>
      <div>
        <AdminPageHeader title={t("title")} description={t("description")} />

        <PendingChangeBanner entityType="oboya_terra" entityId="oboya-terra-page" />

        <div className="grid max-w-3xl gap-6">
          <LocaleFieldTabs value={locale} onChange={setLocale}>
            {(loc) => (
              <div className="grid gap-6">
                <Card>
                  <CardHeader>
                    <CardTitle>{t("metaSection")}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <LocField
                      label={t("metaTitle")}
                      value={settings.meta.title}
                      locale={loc}
                      onChange={(title) => setSettings({ ...settings, meta: { ...settings.meta, title } })}
                    />
                    <LocField
                      label={t("metaDescription")}
                      value={settings.meta.description}
                      locale={loc}
                      multiline
                      onChange={(description) =>
                        setSettings({ ...settings, meta: { ...settings.meta, description } })
                      }
                    />
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle>{t("heroSection")}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <LocField
                      label={t("heroTitle")}
                      value={settings.hero.title}
                      locale={loc}
                      onChange={(title) => setSettings({ ...settings, hero: { ...settings.hero, title } })}
                    />
                    <LocField
                      label={t("heroBody")}
                      hint={t("heroBodyHint")}
                      value={settings.hero.body}
                      locale={loc}
                      multiline
                      onChange={(body) => setSettings({ ...settings, hero: { ...settings.hero, body } })}
                    />
                    <ImageField
                      label={t("heroImage")}
                      value={settings.hero.image}
                      onChange={(image) => setSettings({ ...settings, hero: { ...settings.hero, image } })}
                    />
                  </CardContent>
                </Card>
              </div>
            )}
          </LocaleFieldTabs>

          {settings.blocks.map((block, index) => (
            <Card key={block.id}>
              <CardHeader className="flex-row items-center justify-between gap-2">
                <CardTitle>{t("block", { index: index + 1 })}</CardTitle>
                <div className="flex gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={t("moveUp")}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={t("moveDown")}
                    disabled={index === settings.blocks.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={t("removeBlock")}
                    onClick={() =>
                      setSettings({
                        ...settings,
                        blocks: settings.blocks.filter((_, i) => i !== index),
                      })
                    }
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <LocaleFieldTabs value={locale} onChange={setLocale}>
                  {(loc) => (
                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <Label>{t("titleLabel")}</Label>
                        <Input
                          value={block.title[loc]}
                          onChange={(e) =>
                            updateBlock(index, { title: { ...block.title, [loc]: e.target.value } })
                          }
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label>{t("descriptionLabel")}</Label>
                        <Textarea
                          rows={3}
                          value={block.description[loc]}
                          onChange={(e) =>
                            updateBlock(index, {
                              description: { ...block.description, [loc]: e.target.value },
                            })
                          }
                        />
                      </div>
                    </div>
                  )}
                </LocaleFieldTabs>
                <ImageField
                  label={t("imageLabel")}
                  value={block.image}
                  onChange={(url) => updateBlock(index, { image: url })}
                />
                <div className="space-y-1.5">
                  <Label>{t("shopTarget")}</Label>
                  <p className="text-xs text-muted-foreground">{t("shopTargetHint")}</p>
                  <ShopTargetFields
                    value={block.shop}
                    categories={categories}
                    onChange={(shop) => updateBlock(index, { shop })}
                  />
                </div>
              </CardContent>
            </Card>
          ))}

          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              disabled={settings.blocks.length >= MAX_BLOCKS}
              onClick={addBlock}
            >
              <Plus className="size-4" />
              {t("addBlock")}
            </Button>
            {settings.blocks.length >= MAX_BLOCKS && (
              <span className="text-xs text-muted-foreground">{t("maxBlocks")}</span>
            )}
          </div>

          <LocaleFieldTabs value={locale} onChange={setLocale}>
            {(loc) => (
              <div className="grid gap-6">
                <Card>
                  <CardHeader>
                    <CardTitle>{t("exploreSection")}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <LocField
                      label={t("exploreTitle")}
                      value={settings.explore.title}
                      locale={loc}
                      onChange={(title) =>
                        setSettings({ ...settings, explore: { ...settings.explore, title } })
                      }
                    />
                    <LocField
                      label={t("exploreCta")}
                      value={settings.explore.cta}
                      locale={loc}
                      onChange={(cta) => setSettings({ ...settings, explore: { ...settings.explore, cta } })}
                    />
                    <ShopTargetFields
                      value={settings.exploreShop}
                      categories={categories}
                      onChange={(exploreShop) => setSettings({ ...settings, exploreShop })}
                    />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>{t("whySection")}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <LocField
                      label={t("whyTitle")}
                      value={settings.why.title}
                      locale={loc}
                      onChange={(title) => setSettings({ ...settings, why: { ...settings.why, title } })}
                    />
                    {settings.why.items.map((item, index) => (
                      <div key={item.id} className="space-y-4 rounded-lg border p-4">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-medium">{t("whyItem", { index: index + 1 })}</p>
                          <div className="flex gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={t("moveUp")}
                              disabled={index === 0}
                              onClick={() => moveWhy(index, -1)}
                            >
                              <ArrowUp className="size-4" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={t("moveDown")}
                              disabled={index === settings.why.items.length - 1}
                              onClick={() => moveWhy(index, 1)}
                            >
                              <ArrowDown className="size-4" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={t("removeWhyItem")}
                              disabled={settings.why.items.length <= 1}
                              onClick={() =>
                                setSettings({
                                  ...settings,
                                  why: {
                                    ...settings.why,
                                    items: settings.why.items.filter((_, i) => i !== index),
                                  },
                                })
                              }
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </div>
                        </div>
                        <LocField
                          label={t("itemTitle")}
                          value={item.title}
                          locale={loc}
                          onChange={(title) => updateWhy(index, { title })}
                        />
                        <LocField
                          label={t("itemBody")}
                          value={item.body}
                          locale={loc}
                          multiline
                          onChange={(body) => updateWhy(index, { body })}
                        />
                        <LocField
                          label={t("imageAlt")}
                          value={item.imageAlt}
                          locale={loc}
                          onChange={(imageAlt) => updateWhy(index, { imageAlt })}
                        />
                        <ImageField
                          label={t("imageLabel")}
                          value={item.image}
                          onChange={(image) => updateWhy(index, { image })}
                        />
                      </div>
                    ))}
                    <Button
                      type="button"
                      variant="outline"
                      disabled={settings.why.items.length >= OBOYA_TERRA_MAX_WHY_ITEMS}
                      onClick={() =>
                        setSettings({
                          ...settings,
                          why: {
                            ...settings.why,
                            items: [
                              ...settings.why.items,
                              {
                                id: `why-${Date.now().toString(36)}`,
                                title: emptyLoc(),
                                body: emptyLoc(),
                                imageAlt: emptyLoc(),
                                image: settings.why.items[0]?.image ?? "",
                              },
                            ],
                          },
                        })
                      }
                    >
                      <Plus className="size-4" />
                      {t("addWhyItem")}
                    </Button>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>{tRelated("sectionTitle")}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <LocField
                      label={tRelated("title")}
                      value={settings.related.title}
                      locale={loc}
                      onChange={(title) => setSettings({ ...settings, related: { ...settings.related, title } })}
                    />
                    <RelatedContentPicker
                      caseStudyIds={settings.related.caseStudyIds}
                      insightIds={settings.related.insightIds}
                      max={OBOYA_TERRA_MAX_RELATED}
                      caseStudiesHint={tRelated("terraCaseStudiesHint", { max: OBOYA_TERRA_MAX_RELATED })}
                      insightsHint={tRelated("terraInsightsHint", { max: OBOYA_TERRA_MAX_RELATED })}
                      onChange={(next) => setSettings({ ...settings, related: { ...settings.related, ...next } })}
                    />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>{t("ctaSection")}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <LocField
                      label={t("ctaTitle")}
                      value={settings.cta.title}
                      locale={loc}
                      onChange={(title) => setSettings({ ...settings, cta: { ...settings.cta, title } })}
                    />
                    <LocField
                      label={t("ctaBody")}
                      value={settings.cta.body}
                      locale={loc}
                      multiline
                      onChange={(body) => setSettings({ ...settings, cta: { ...settings.cta, body } })}
                    />
                    <LocField
                      label={t("ctaButton")}
                      value={settings.cta.button}
                      locale={loc}
                      onChange={(button) => setSettings({ ...settings, cta: { ...settings.cta, button } })}
                    />
                    <div className="space-y-1.5">
                      <Label>{t("ctaHref")}</Label>
                      <p className="text-xs text-muted-foreground">{t("ctaHrefHint")}</p>
                      <Input
                        value={settings.cta.href}
                        onChange={(e) =>
                          setSettings({ ...settings, cta: { ...settings.cta, href: e.target.value } })
                        }
                      />
                    </div>
                    <ImageField
                      label={t("ctaImage")}
                      value={settings.cta.image}
                      onChange={(image) => setSettings({ ...settings, cta: { ...settings.cta, image } })}
                    />
                  </CardContent>
                </Card>
              </div>
            )}
          </LocaleFieldTabs>

          <Button onClick={handleSave} className="w-fit rounded-full bg-oboya-green">
            {t("save")}
          </Button>
          <EditorGuard dirty onSave={() => void handleSave()} />
        </div>
      </div>
    </Can>
  );
}
