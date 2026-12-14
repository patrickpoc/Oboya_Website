"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { ImageField } from "@/components/admin/media/ImageField";
import { LocalizedFieldGrid } from "@/components/admin/marketplace/LocalizedFieldGrid";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CATALOG_DOWNLOAD_FORMATS,
  SHOP_CONFIG_PAGE_SIZES,
  SHOP_CONFIG_QUOTE_REMINDER_RANGE,
  SHOP_CONFIG_QUOTE_VALIDITY_RANGE,
  SHOP_CONFIG_RFQ_FIELD_KEYS,
  SHOP_HOME_MAX_BANNERS,
  SHOP_HOME_MAX_TRUST_ITEMS,
  SHOP_TRUST_ICONS,
  type ShopConfig,
  type ShopConfigHeroSlide,
  type ShopConfigTrustItem,
  type ShopTrustIcon,
  type ShopConfigRfqFieldKey,
} from "@/lib/cms/shop-config/types";
import { emptyBanner, emptyHeroSlide } from "@/lib/cms/shop-config/defaults";
import type { CmsLocale, LocalizedString } from "@/lib/cms/types";
import type { ShopCountry, SortOption, ViewMode } from "@/lib/shop/types";

type Props = {
  value: ShopConfig;
  onChange: (next: ShopConfig) => void;
  countries: ShopCountry[];
};

const SORT_OPTIONS: SortOption[] = [
  "relevance",
  "name_asc",
  "name_desc",
  "price_asc",
  "price_desc",
  "availability",
];

function asLocalizedString(value: ShopConfig["rfq"]["introI18n"]): LocalizedString {
  return {
    en: value.en ?? "",
    "pt-BR": value["pt-BR"] ?? "",
    es: value.es ?? "",
    "zh-CN": value["zh-CN"] ?? "",
  };
}

const EMPTY_LOCALIZED: LocalizedString = { en: "", "pt-BR": "", es: "", "zh-CN": "" };

export function ShopConfigForm({ value, onChange, countries }: Props) {
  const t = useTranslations("admin.shopConfig");

  const selectedCountry = useMemo(
    () =>
      countries.find((country) => country.code === value.market.defaultCountryCode) ??
      null,
    [countries, value.market.defaultCountryCode]
  );

  const patch = (partial: Partial<ShopConfig>) => {
    onChange({ ...value, ...partial });
  };

  const setLocalized = (
    section: "rfq",
    key: "introI18n" | "confirmationI18n",
    locale: CmsLocale,
    nextValue: string
  ) => {
    if (section === "rfq" && (key === "introI18n" || key === "confirmationI18n")) {
      patch({
        rfq: {
          ...value.rfq,
          [key]: { ...value.rfq[key], [locale]: nextValue },
        },
      });
      return;
    }
  };

  const banners = value.home.banners;
  const trust = value.home.trust;

  const patchHome = (partial: Partial<ShopConfig["home"]>) => {
    patch({ home: { ...value.home, ...partial } });
  };

  // Keep the deprecated single `banner` mirroring the first enabled slide (server does too).
  const setBanners = (next: ShopConfigHeroSlide[]) => {
    const first = next.find((slide) => slide.enabled);
    patch({
      banner: first
        ? {
            enabled: true,
            imageUrl: first.imageUrl,
            href: first.href,
            titleI18n: first.titleI18n,
            subtitleI18n: first.subtitleI18n,
          }
        : emptyBanner(),
      home: { ...value.home, banners: next },
    });
  };

  const setSlide = (index: number, partial: Partial<ShopConfigHeroSlide>) =>
    setBanners(banners.map((slide, i) => (i === index ? { ...slide, ...partial } : slide)));

  const moveSlide = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= banners.length) return;
    const next = [...banners];
    [next[index], next[target]] = [next[target], next[index]];
    setBanners(next);
  };

  const setTrust = (index: number, partial: Partial<ShopConfigTrustItem>) =>
    patchHome({ trust: trust.map((item, i) => (i === index ? { ...item, ...partial } : item)) });

  const setRfqField = (
    fieldKey: ShopConfigRfqFieldKey,
    patchField: Partial<ShopConfig["rfq"]["fields"][ShopConfigRfqFieldKey]>
  ) => {
    const current = value.rfq.fields[fieldKey];
    const next = { ...current, ...patchField };
    if (next.required) next.visible = true;
    patch({
      rfq: {
        ...value.rfq,
        fields: { ...value.rfq.fields, [fieldKey]: next },
      },
    });
  };

  // Free typing in a draft; clamp to the allowed range on blur (the server clamps on save too).
  const [draft, setDraft] = useState<Partial<Record<"quoteValidityDays" | "quoteReminderDays", string>>>({});
  const commitRfqNumber = (key: "quoteValidityDays" | "quoteReminderDays") => {
    const raw = draft[key];
    if (raw === undefined) return;
    const range =
      key === "quoteValidityDays"
        ? SHOP_CONFIG_QUOTE_VALIDITY_RANGE
        : SHOP_CONFIG_QUOTE_REMINDER_RANGE;
    const n = Math.round(Number(raw));
    const clamped = raw.trim() !== "" && Number.isFinite(n) ? Math.min(range.max, Math.max(range.min, n)) : range.min;
    patch({ rfq: { ...value.rfq, [key]: clamped } });
    setDraft((d) => ({ ...d, [key]: undefined }));
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base text-oboya-blue-dark">
            {t("catalogSection")}
          </CardTitle>
          <CardDescription>{t("catalogHint")}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label>{t("defaultView")}</Label>
            <Select
              value={value.catalog.defaultViewMode}
              onValueChange={(next) =>
                patch({
                  catalog: {
                    ...value.catalog,
                    defaultViewMode: next as ViewMode,
                  },
                })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="grid">{t("viewGrid")}</SelectItem>
                <SelectItem value="list">{t("viewList")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>{t("defaultSort")}</Label>
            <Select
              value={value.catalog.defaultSort}
              onValueChange={(next) =>
                patch({
                  catalog: {
                    ...value.catalog,
                    defaultSort: next as SortOption,
                  },
                })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SORT_OPTIONS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {t(`sort_${option}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>{t("pageSize")}</Label>
            <Select
              value={String(value.catalog.pageSize)}
              onValueChange={(next) =>
                patch({
                  catalog: {
                    ...value.catalog,
                    pageSize: Number(next) as ShopConfig["catalog"]["pageSize"],
                  },
                })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SHOP_CONFIG_PAGE_SIZES.map((size) => (
                  <SelectItem key={size} value={String(size)}>
                    {size}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t("pageSizeHint")}</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base text-oboya-blue-dark">
            {t("rfqSection")}
          </CardTitle>
          <CardDescription>{t("rfqHint")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={value.rfq.enabled}
              onCheckedChange={(checked) =>
                patch({ rfq: { ...value.rfq, enabled: checked === true } })
              }
            />
            {t("rfqEnabled")}
          </label>

          <div className="space-y-3 rounded-lg border border-border/60 p-4">
            <p className="text-sm font-medium text-oboya-blue-dark">{t("accountsSection")}</p>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={value.rfq.requireAccount}
                disabled={!value.rfq.enabled}
                onCheckedChange={(checked) =>
                  patch({ rfq: { ...value.rfq, requireAccount: checked === true } })
                }
              />
              {t("requireAccount")}
            </label>
            <p className="text-xs text-muted-foreground">{t("requireAccountHint")}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="quote-validity-days">{t("quoteValidityDays")}</Label>
                <Input
                  id="quote-validity-days"
                  type="number"
                  inputMode="numeric"
                  min={SHOP_CONFIG_QUOTE_VALIDITY_RANGE.min}
                  max={SHOP_CONFIG_QUOTE_VALIDITY_RANGE.max}
                  value={draft.quoteValidityDays ?? value.rfq.quoteValidityDays}
                  onChange={(e) => setDraft((d) => ({ ...d, quoteValidityDays: e.target.value }))}
                  onBlur={() => commitRfqNumber("quoteValidityDays")}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="quote-reminder-days">{t("quoteReminderDays")}</Label>
                <Input
                  id="quote-reminder-days"
                  type="number"
                  inputMode="numeric"
                  min={SHOP_CONFIG_QUOTE_REMINDER_RANGE.min}
                  max={SHOP_CONFIG_QUOTE_REMINDER_RANGE.max}
                  value={draft.quoteReminderDays ?? value.rfq.quoteReminderDays}
                  onChange={(e) => setDraft((d) => ({ ...d, quoteReminderDays: e.target.value }))}
                  onBlur={() => commitRfqNumber("quoteReminderDays")}
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">{t("quoteDaysHint")}</p>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium text-oboya-blue-dark">{t("rfqFields")}</p>
            <p className="text-xs text-muted-foreground">{t("rfqPrivacyNote")}</p>
            <div className="overflow-x-auto rounded-lg border border-border/60">
              <table className="w-full min-w-[28rem] text-left text-sm">
                <thead className="bg-oboya-soft-white text-xs uppercase tracking-wide text-oboya-blue-dark/70">
                  <tr>
                    <th className="px-3 py-2 font-medium">{t("fieldColumn")}</th>
                    <th className="px-3 py-2 font-medium">{t("rfqVisible")}</th>
                    <th className="px-3 py-2 font-medium">{t("rfqRequired")}</th>
                  </tr>
                </thead>
                <tbody>
                  {SHOP_CONFIG_RFQ_FIELD_KEYS.map((key) => {
                    const field = value.rfq.fields[key];
                    return (
                      <tr key={key} className="border-t border-border/50">
                        <td className="px-3 py-2">{t(`field_${key}`)}</td>
                        <td className="px-3 py-2">
                          <Checkbox
                            checked={field.visible}
                            disabled={!value.rfq.enabled || field.required}
                            onCheckedChange={(checked) =>
                              setRfqField(key, { visible: checked === true })
                            }
                          />
                        </td>
                        <td className="px-3 py-2">
                          <Checkbox
                            checked={field.required}
                            disabled={!value.rfq.enabled}
                            onCheckedChange={(checked) =>
                              setRfqField(key, { required: checked === true })
                            }
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <LocalizedFieldGrid
            label={t("rfqIntro")}
            value={asLocalizedString(value.rfq.introI18n)}
            multiline
            rows={3}
            onChange={(locale, next) => setLocalized("rfq", "introI18n", locale, next)}
          />
          <p className="-mt-3 text-xs text-muted-foreground">{t("rfqIntroHint")}</p>
          <LocalizedFieldGrid
            label={t("rfqConfirmation")}
            value={asLocalizedString(value.rfq.confirmationI18n)}
            multiline
            rows={3}
            onChange={(locale, next) =>
              setLocalized("rfq", "confirmationI18n", locale, next)
            }
          />
          <p className="-mt-3 text-xs text-muted-foreground">
            {t("rfqConfirmationHint")}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base text-oboya-blue-dark">
            {t("catalogDownloadSection")}
          </CardTitle>
          <CardDescription>{t("catalogDownloadHint")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <label className="flex items-center gap-2 text-sm font-medium">
            <Checkbox
              checked={value.catalogDownload.enabled}
              onCheckedChange={(checked) =>
                patch({ catalogDownload: { ...value.catalogDownload, enabled: checked === true } })
              }
            />
            {t("catalogDownloadEnabled")}
          </label>
          {CATALOG_DOWNLOAD_FORMATS.map((format) => (
            <label key={format} className="flex items-center gap-2 pl-6 text-sm">
              <Checkbox
                checked={value.catalogDownload[format]}
                disabled={!value.catalogDownload.enabled}
                onCheckedChange={(checked) =>
                  patch({ catalogDownload: { ...value.catalogDownload, [format]: checked === true } })
                }
              />
              {t(`catalogDownloadFormat_${format}`)}
            </label>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base text-oboya-blue-dark">
            {t("quickLinksSection")}
          </CardTitle>
          <CardDescription>{t("quickLinksHint")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {(
            [
              ["offers", "quickLinkOffers"],
              ["bestSellers", "quickLinkBestSellers"],
              ["quote", "quickLinkQuote"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={value.header.quickLinks[key]}
                onCheckedChange={(checked) =>
                  patch({
                    header: { quickLinks: { ...value.header.quickLinks, [key]: checked === true } },
                  })
                }
              />
              {t(label)}
            </label>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base text-oboya-blue-dark">
            {t("homeSection")}
          </CardTitle>
          <CardDescription>{t("homeHint")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium text-oboya-blue-dark">
                {t("slidesTitle")} ({banners.length}/{SHOP_HOME_MAX_BANNERS})
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={banners.length >= SHOP_HOME_MAX_BANNERS}
                onClick={() =>
                  setBanners([
                    ...banners,
                    { ...emptyHeroSlide(`slide-${Date.now()}`), enabled: true },
                  ])
                }
              >
                <Plus className="size-4" />
                {t("addSlide")}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">{t("slidesHint")}</p>
            {banners.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("noSlides")}</p>
            ) : null}
            {banners.map((slide, index) => (
              <div
                key={slide.id}
                className="space-y-4 rounded-lg border border-border/60 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={slide.enabled}
                      onCheckedChange={(checked) =>
                        setSlide(index, { enabled: checked === true })
                      }
                    />
                    {t("slideEnabled", { number: index + 1 })}
                  </label>
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={t("moveUp")}
                      disabled={index === 0}
                      onClick={() => moveSlide(index, -1)}
                    >
                      <ArrowUp className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={t("moveDown")}
                      disabled={index === banners.length - 1}
                      onClick={() => moveSlide(index, 1)}
                    >
                      <ArrowDown className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={t("removeSlide")}
                      onClick={() => setBanners(banners.filter((_, i) => i !== index))}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
                <ImageField
                  label={t("bannerImage")}
                  value={slide.imageUrl}
                  optional
                  onChange={(url) => setSlide(index, { imageUrl: url })}
                />
                <div className="space-y-1.5">
                  <Label htmlFor={`shop-slide-href-${slide.id}`}>{t("bannerHref")}</Label>
                  <Input
                    id={`shop-slide-href-${slide.id}`}
                    value={slide.href}
                    placeholder={t("bannerHrefPlaceholder")}
                    onChange={(event) => setSlide(index, { href: event.target.value })}
                  />
                </div>
                <LocalizedFieldGrid
                  label={t("slideEyebrow")}
                  value={asLocalizedString(slide.eyebrowI18n)}
                  onChange={(locale, next) =>
                    setSlide(index, {
                      eyebrowI18n: { ...slide.eyebrowI18n, [locale]: next },
                    })
                  }
                />
                <LocalizedFieldGrid
                  label={t("bannerTitle")}
                  value={asLocalizedString(slide.titleI18n)}
                  onChange={(locale, next) =>
                    setSlide(index, {
                      titleI18n: { ...slide.titleI18n, [locale]: next },
                    })
                  }
                />
                <LocalizedFieldGrid
                  label={t("bannerSubtitle")}
                  value={asLocalizedString(slide.subtitleI18n)}
                  multiline
                  rows={2}
                  onChange={(locale, next) =>
                    setSlide(index, {
                      subtitleI18n: { ...slide.subtitleI18n, [locale]: next },
                    })
                  }
                />
                <LocalizedFieldGrid
                  label={t("slideCta")}
                  value={asLocalizedString(slide.ctaLabelI18n)}
                  onChange={(locale, next) =>
                    setSlide(index, {
                      ctaLabelI18n: { ...slide.ctaLabelI18n, [locale]: next },
                    })
                  }
                />
              </div>
            ))}
          </div>

          <div className="space-y-3">
            <p className="text-sm font-medium text-oboya-blue-dark">
              {t("trustTitle")} ({trust.length}/{SHOP_HOME_MAX_TRUST_ITEMS})
            </p>
            <p className="text-xs text-muted-foreground">{t("trustHint")}</p>
            {trust.map((item, index) => (
              <div
                key={item.id}
                className="space-y-4 rounded-lg border border-border/60 p-4"
              >
                <div className="flex items-end justify-between gap-2">
                  <div className="w-48 space-y-1.5">
                    <Label>{t("trustIcon")}</Label>
                    <Select
                      value={item.icon}
                      onValueChange={(next) =>
                        setTrust(index, { icon: next as ShopTrustIcon })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SHOP_TRUST_ICONS.map((icon) => (
                          <SelectItem key={icon} value={icon}>
                            {t(`trustIcon_${icon}`)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={t("removeTrust")}
                    onClick={() =>
                      patchHome({ trust: trust.filter((_, i) => i !== index) })
                    }
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
                <LocalizedFieldGrid
                  label={t("bannerTitle")}
                  value={asLocalizedString(item.titleI18n)}
                  onChange={(locale, next) =>
                    setTrust(index, { titleI18n: { ...item.titleI18n, [locale]: next } })
                  }
                />
                <LocalizedFieldGrid
                  label={t("trustText")}
                  value={asLocalizedString(item.textI18n)}
                  multiline
                  rows={2}
                  onChange={(locale, next) =>
                    setTrust(index, { textI18n: { ...item.textI18n, [locale]: next } })
                  }
                />
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={trust.length >= SHOP_HOME_MAX_TRUST_ITEMS}
              onClick={() =>
                patchHome({
                  trust: [
                    ...trust,
                    {
                      id: `trust-${Date.now()}`,
                      icon: "factory",
                      titleI18n: EMPTY_LOCALIZED,
                      textI18n: EMPTY_LOCALIZED,
                    },
                  ],
                })
              }
            >
              <Plus className="size-4" />
              {t("addTrust")}
            </Button>
          </div>

          <div className="space-y-2">
            <LocalizedFieldGrid
              label={t("benefitBullets")}
              value={asLocalizedString(value.home.benefitBulletsI18n)}
              multiline
              rows={4}
              onChange={(locale, next) =>
                patchHome({
                  benefitBulletsI18n: { ...value.home.benefitBulletsI18n, [locale]: next },
                })
              }
            />
            <p className="text-xs text-muted-foreground">{t("benefitBulletsHint")}</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base text-oboya-blue-dark">
            {t("marketSection")}
          </CardTitle>
          <CardDescription>{t("marketHint")}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>{t("defaultCountry")}</Label>
            <Select
              value={value.market.defaultCountryCode ?? "__none__"}
              onValueChange={(next) => {
                if (next === "__none__") {
                  patch({
                    market: {
                      ...value.market,
                      defaultCountryCode: null,
                      defaultCurrencyCode: null,
                    },
                  });
                  return;
                }
                const country = countries.find((item) => item.code === next);
                patch({
                  market: {
                    ...value.market,
                    defaultCountryCode: next,
                    defaultCurrencyCode:
                      country?.defaultCurrency?.toUpperCase() ?? null,
                  },
                });
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">{t("defaultCountryAll")}</SelectItem>
                {countries.map((country) => (
                  <SelectItem key={country.code} value={country.code}>
                    {country.name || country.code}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>{t("defaultCurrency")}</Label>
            <Select
              value={value.market.defaultCurrencyCode ?? "__country__"}
              disabled={!selectedCountry}
              onValueChange={(next) =>
                patch({
                  market: {
                    ...value.market,
                    defaultCurrencyCode:
                      next === "__country__"
                        ? selectedCountry?.defaultCurrency?.toUpperCase() ?? null
                        : next,
                  },
                })
              }
            >
              <SelectTrigger>
                <SelectValue placeholder={t("useCountryDefault")} />
              </SelectTrigger>
              <SelectContent>
                {selectedCountry ? (
                  selectedCountry.currencies.map((code) => (
                    <SelectItem key={code} value={code}>
                      {code}
                      {code === selectedCountry.defaultCurrency
                        ? ` (${t("useCountryDefault")})`
                        : ""}
                    </SelectItem>
                  ))
                ) : (
                  <SelectItem value="__country__">{t("useCountryDefault")}</SelectItem>
                )}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
