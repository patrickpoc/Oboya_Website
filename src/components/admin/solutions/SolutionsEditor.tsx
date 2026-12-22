"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MasterDetailLayout, StatusPill } from "@/components/admin/common";
import { FeaturedCaseStudiesField } from "@/components/admin/solutions/FeaturedCaseStudiesField";
import { FeaturedInsightsField } from "@/components/admin/solutions/RelatedContentPicker";
import { ImageField } from "@/components/admin/media/ImageField";
import { ShopFilterTargetFields } from "@/components/admin/solutions/ShopFilterTargetFields";
import { CMS_LOCALES } from "@/contexts/AdminContext";
import type { CmsCaseStudy } from "@/lib/cms/repositories/case-studies-repository";
import {
  MAX_FEATURED_CASE_STUDIES,
  CATEGORY_PAGE_TEXT_KEYS,
  MAX_CATEGORY_RELATED,
  type SolutionsBannerCropId,
  type SolutionsPageBanner,
  type SolutionsPageCrop,
  type SolutionsPageSettings,
} from "@/lib/cms/repositories/solutions-page-repository";
import type { CmsLocale, LocalizedString } from "@/lib/cms/types";
import type { ShopCategory, ShopFilterOptions } from "@/lib/shop/types";
import { SOLUTION_CATEGORY_IDS } from "@/lib/solutions/category-stages";
import { buildShopHrefForSolution } from "@/lib/solutions/solutions-shop-linking";
import { cn } from "@/lib/utils";

const MAX_CHALLENGES = 8;
const BANNER_CROP_IDS: SolutionsBannerCropId[] = ["flowers", "vegetables", "fruits"];

type Selection =
  | { kind: "hero" }
  | { kind: "cta" }
  | { kind: "categoryTexts" }
  | { kind: "crop"; id: string }
  | { kind: "banner"; id: string };

type Issue = "noFeatured" | "noChallenges" | "untranslated" | "noImage" | "noTitle" | "noTags";

export function emptyLocalized(en = ""): LocalizedString {
  return { en, "pt-BR": "", es: "", "zh-CN": "" };
}

function setLocalized(current: LocalizedString, locale: CmsLocale, value: string): LocalizedString {
  return { ...current, [locale]: value };
}

function isMissing(value: LocalizedString, locale: CmsLocale): boolean {
  return !(value[locale] ?? "").trim();
}

function anyMissing(values: LocalizedString[], locale: CmsLocale): boolean {
  return values.some((value) => isMissing(value, locale));
}

function allLocalesText(value: LocalizedString): string {
  return CMS_LOCALES.map((loc) => value[loc.value] ?? "").join(" ");
}

/** Texts the public page renders for this filter ("All Crops" only shows the chip label). */
function cropTexts(crop: SolutionsPageCrop): LocalizedString[] {
  if (crop.id === "all") return [crop.label];
  return [crop.label, crop.sectorTitle, crop.description, ...crop.challenges];
}

function cropIssues(crop: SolutionsPageCrop): Issue[] {
  const issues: Issue[] = [];
  if (crop.featuredCaseStudyIds.length === 0) issues.push("noFeatured");
  if (crop.id !== "all" && crop.challenges.length === 0) issues.push("noChallenges");
  if (CMS_LOCALES.some((loc) => anyMissing(cropTexts(crop), loc.value))) {
    issues.push("untranslated");
  }
  return issues;
}

function bannerTexts(banner: SolutionsPageBanner): LocalizedString[] {
  return [banner.title, ...banner.tags];
}

function bannerIssues(banner: SolutionsPageBanner): Issue[] {
  const issues: Issue[] = [];
  if (!banner.image.trim()) issues.push("noImage");
  if (!banner.title.en.trim()) issues.push("noTitle");
  if (banner.tags.length === 0) issues.push("noTags");
  if (CMS_LOCALES.some((loc) => anyMissing(bannerTexts(banner), loc.value))) {
    issues.push("untranslated");
  }
  return issues;
}

function sameKey(a: Selection, b: Selection): boolean {
  return a.kind === b.kind && ("id" in a ? a.id : "") === ("id" in b ? b.id : "");
}

interface SolutionsEditorProps {
  settings: SolutionsPageSettings;
  /** Last saved state; used for the per-item "modified" dot. */
  saved: SolutionsPageSettings | null;
  onChange: (next: SolutionsPageSettings) => void;
  studies: CmsCaseStudy[];
  studiesFailed: boolean;
  categories: ShopCategory[];
  filterOptions: ShopFilterOptions;
}

export function SolutionsEditor({
  settings,
  saved,
  onChange,
  studies,
  studiesFailed,
  categories,
  filterOptions,
}: SolutionsEditorProps) {
  const t = useTranslations("admin.website.solutions");
  const tCommon = useTranslations("admin.common");
  const [selection, setSelection] = useState<Selection>({ kind: "hero" });
  const [locale, setLocale] = useState<CmsLocale>("en");
  const [query, setQuery] = useState("");
  const [removeBannerId, setRemoveBannerId] = useState<string | null>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const selectionKey = `${selection.kind}:${"id" in selection ? selection.id : ""}`;

  // Below `lg` the list sits above the detail pane: bring the editor into view on select.
  useEffect(() => {
    if (window.innerWidth >= 1024) return;
    detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [selectionKey]);

  const q = query.trim().toLowerCase();
  const matches = (...texts: string[]) =>
    !q || texts.some((text) => text.toLowerCase().includes(q));

  const isModified = (
    kind: "hero" | "cta" | "crop" | "banner" | "categoryTexts",
    id?: string
  ) => {
    if (!saved) return false;
    if (kind === "categoryTexts")
      return JSON.stringify(settings.categoryPage) !== JSON.stringify(saved.categoryPage);
    const list = kind === "crop" ? settings.crops : settings.banners;
    const savedList = kind === "crop" ? saved.crops : saved.banners;
    const current = list.find((item) => item.id === id);
    const before = savedList.find((item) => item.id === id);
    return JSON.stringify(current) !== JSON.stringify(before);
  };

  const pageItems = [
    { key: { kind: "hero" } as Selection, label: t("hero"), subtitle: settings.hero.headline.en },
    { key: { kind: "cta" } as Selection, label: t("cta"), subtitle: settings.cta.title.en },
    {
      key: { kind: "categoryTexts" } as Selection,
      label: t("related.textsItem"),
      subtitle: settings.categoryPage.texts.featuredTitle.en,
    },
  ].filter((item) => matches(item.label, item.subtitle));

  const cropItems = settings.crops.filter((crop) =>
    matches(crop.id, allLocalesText(crop.label), allLocalesText(crop.sectorTitle))
  );
  const bannerItems = settings.banners.filter((banner) =>
    matches(banner.id, allLocalesText(banner.title))
  );
  const nothingMatches =
    pageItems.length === 0 &&
    cropItems.length === 0 &&
    bannerItems.length === 0;

  const selectedCrop =
    selection.kind === "crop" ? settings.crops.find((c) => c.id === selection.id) : undefined;
  const selectedBanner =
    selection.kind === "banner" ? settings.banners.find((b) => b.id === selection.id) : undefined;

  const updateCrop = (id: string, patch: Partial<SolutionsPageCrop>) =>
    onChange({
      ...settings,
      crops: settings.crops.map((crop) => (crop.id === id ? { ...crop, ...patch } : crop)),
    });

  const updateBanner = (id: string, patch: Partial<SolutionsPageBanner>) =>
    onChange({
      ...settings,
      banners: settings.banners.map((banner) =>
        banner.id === id ? { ...banner, ...patch } : banner
      ),
    });

  const addBanner = () => {
    const id = `banner-${Date.now()}`;
    onChange({
      ...settings,
      banners: [
        ...settings.banners,
        {
          id,
          image: "/assets/homepage/capabilities-value-chain.jpg",
          title: emptyLocalized(t("newBannerTitle")),
          tags: [emptyLocalized(t("newTag"))],
          shop: {},
        },
      ],
    });
    setSelection({ kind: "banner", id });
  };

  const removeBanner = (id: string) => {
    onChange({ ...settings, banners: settings.banners.filter((banner) => banner.id !== id) });
    if (selection.kind === "banner" && selection.id === id) setSelection({ kind: "hero" });
  };

  const bannerToRemove = settings.banners.find((banner) => banner.id === removeBannerId);

  return (
    <>
      <MasterDetailLayout
        listWidth="300px"
        list={
          <nav
            aria-label={t("title")}
            className="flex max-h-[70vh] flex-col lg:max-h-[calc(100vh-7rem)]"
          >
            <div className="border-b border-border/60 p-3">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={t("editor.search")}
                  aria-label={t("editor.search")}
                  className="pl-8"
                />
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              {nothingMatches ? (
                <p className="px-3 py-6 text-center text-sm text-muted-foreground">
                  {t("editor.noMatches")}
                </p>
              ) : null}

              {pageItems.length > 0 ? (
                <ListGroup title={t("editor.pageGroup")}>
                  {pageItems.map((item) => (
                    <ListItem
                      key={item.key.kind}
                      active={sameKey(selection, item.key)}
                      modified={isModified(item.key.kind)}
                      title={item.label}
                      subtitle={item.subtitle}
                      onSelect={() => setSelection(item.key)}
                    />
                  ))}
                </ListGroup>
              ) : null}

              {cropItems.length > 0 ? (
                <ListGroup title={t("editor.cropsGroup")} count={settings.crops.length}>
                  {cropItems.map((crop) => {
                    const issues = cropIssues(crop);
                    return (
                      <ListItem
                        key={crop.id}
                        active={selection.kind === "crop" && selection.id === crop.id}
                        modified={isModified("crop", crop.id)}
                        title={crop.label.en || crop.id}
                        subtitle={crop.id}
                        issues={issues.map((issue) => t(`editor.issues.${issue}`))}
                        onSelect={() => setSelection({ kind: "crop", id: crop.id })}
                      >
                        <StatusPill tone="neutral" size="xs">
                          {t("editor.challengesCount", { count: crop.challenges.length })}
                        </StatusPill>
                        {crop.featuredCaseStudyIds.length > 0 ? (
                          <StatusPill tone="brand" size="xs">
                            {t("editor.featuredCount", {
                              count: crop.featuredCaseStudyIds.length,
                            })}
                          </StatusPill>
                        ) : (
                          <StatusPill tone="muted" size="xs">
                            {t("editor.noFeatured")}
                          </StatusPill>
                        )}
                      </ListItem>
                    );
                  })}
                </ListGroup>
              ) : null}

              {bannerItems.length > 0 ? (
                <ListGroup title={t("editor.bannersGroup")} count={settings.banners.length}>
                  {bannerItems.map((banner) => (
                    <ListItem
                      key={banner.id}
                      active={selection.kind === "banner" && selection.id === banner.id}
                      modified={isModified("banner", banner.id)}
                      title={banner.title.en || tCommon("untitled")}
                      subtitle={banner.tags.map((tag) => tag.en).filter(Boolean).join(" · ")}
                      issues={bannerIssues(banner).map((issue) => t(`editor.issues.${issue}`))}
                      onSelect={() => setSelection({ kind: "banner", id: banner.id })}
                    />
                  ))}
                </ListGroup>
              ) : null}
            </div>

            <div className="border-t border-border/60 p-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full justify-start"
                onClick={addBanner}
              >
                <Plus className="size-4" aria-hidden />
                {t("addBanner")}
              </Button>
            </div>
          </nav>
        }
        detail={
          <div ref={detailRef} className="scroll-mt-20 space-y-4 p-4 sm:p-5">
            {selection.kind === "hero" ? (
              <>
                <DetailHeader title={t("hero")} />
                <LocaleTabs
                  idPrefix="hero-locale"
                  value={locale}
                  onChange={setLocale}
                  incomplete={(loc) => anyMissing([settings.hero.headline, settings.hero.body], loc)}
                />
                <LocalizedField
                  id="hero-headline"
                  label={t("headline")}
                  locale={locale}
                  value={settings.hero.headline}
                  onChange={(headline) =>
                    onChange({ ...settings, hero: { ...settings.hero, headline } })
                  }
                />
                <LocalizedField
                  id="hero-body"
                  label={t("body")}
                  locale={locale}
                  rows={5}
                  value={settings.hero.body}
                  onChange={(body) => onChange({ ...settings, hero: { ...settings.hero, body } })}
                />
                <div className="space-y-1">
                  <ImageField
                    label={t("related.heroImage")}
                    value={settings.hero.image}
                    onChange={(image) => onChange({ ...settings, hero: { ...settings.hero, image } })}
                    optional
                  />
                  <p className="text-xs text-muted-foreground">{t("related.heroImageHint")}</p>
                </div>
              </>
            ) : null}

            {selection.kind === "cta" ? (
              <>
                <DetailHeader title={t("cta")} />
                <LocaleTabs
                  idPrefix="cta-locale"
                  value={locale}
                  onChange={setLocale}
                  incomplete={(loc) =>
                    anyMissing(
                      [settings.cta.title, settings.cta.description, settings.cta.buttonLabel],
                      loc
                    )
                  }
                />
                <LocalizedField
                  id="cta-title"
                  label={tCommon("title")}
                  locale={locale}
                  value={settings.cta.title}
                  onChange={(title) => onChange({ ...settings, cta: { ...settings.cta, title } })}
                />
                <LocalizedField
                  id="cta-description"
                  label={tCommon("description")}
                  locale={locale}
                  rows={3}
                  value={settings.cta.description}
                  onChange={(description) =>
                    onChange({ ...settings, cta: { ...settings.cta, description } })
                  }
                />
                <div className="grid gap-3 md:grid-cols-2">
                  <LocalizedField
                    id="cta-button"
                    label={t("buttonLabel")}
                    locale={locale}
                    value={settings.cta.buttonLabel}
                    onChange={(buttonLabel) =>
                      onChange({ ...settings, cta: { ...settings.cta, buttonLabel } })
                    }
                  />
                  <Field id="cta-href" label={t("buttonHref")}>
                    <Input
                      id="cta-href"
                      value={settings.cta.href}
                      onChange={(event) =>
                        onChange({
                          ...settings,
                          cta: { ...settings.cta, href: event.target.value },
                        })
                      }
                    />
                  </Field>
                </div>
                <ImageField
                  label={t("related.ctaImage")}
                  value={settings.cta.image}
                  onChange={(image) => onChange({ ...settings, cta: { ...settings.cta, image } })}
                />
              </>
            ) : null}

            {selection.kind === "categoryTexts" ? (
              <>
                <DetailHeader title={t("related.textsItem")} />
                <p className="text-xs text-muted-foreground">{t("related.textsHint")}</p>
                <LocaleTabs
                  idPrefix="category-texts-locale"
                  value={locale}
                  onChange={setLocale}
                  incomplete={(loc) =>
                    anyMissing(Object.values(settings.categoryPage.texts), loc)
                  }
                />
                <div className="grid gap-3 md:grid-cols-2">
                  {CATEGORY_PAGE_TEXT_KEYS.map((key) => (
                    <LocalizedField
                      key={key}
                      id={`category-text-${key}`}
                      label={t(`related.texts.${key}`)}
                      locale={locale}
                      value={settings.categoryPage.texts[key]}
                      onChange={(next) =>
                        onChange({
                          ...settings,
                          categoryPage: {
                            ...settings.categoryPage,
                            texts: { ...settings.categoryPage.texts, [key]: next },
                          },
                        })
                      }
                    />
                  ))}
                </div>
                <h4 className="pt-2 text-sm font-semibold">{t("related.shopCategoriesTitle")}</h4>
                <p className="text-xs text-muted-foreground">{t("related.shopCategoryHint")}</p>
                <div className="grid gap-3 md:grid-cols-2">
                  {SOLUTION_CATEGORY_IDS.map((id) => (
                    <div key={id} className="space-y-1.5">
                      <label htmlFor={`shop-category-${id}`} className="text-sm font-medium">
                        {t(`related.shopCategoryLabels.${id}`)}
                      </label>
                      <select
                        id={`shop-category-${id}`}
                        className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm"
                        value={settings.categoryPage.shopCategoryIds[id] ?? ""}
                        onChange={(event) => {
                          const next = { ...settings.categoryPage.shopCategoryIds };
                          if (event.target.value) next[id] = event.target.value;
                          else delete next[id];
                          onChange({
                            ...settings,
                            categoryPage: { ...settings.categoryPage, shopCategoryIds: next },
                          });
                        }}
                      >
                        <option value="">{t("related.shopCategoryNone")}</option>
                        {categories.map((category) => (
                          <option key={category.id} value={category.id}>
                            {category.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </>
            ) : null}

            {selectedCrop ? (
              <CropDetail
                key={selectedCrop.id}
                crop={selectedCrop}
                locale={locale}
                onLocaleChange={setLocale}
                onChange={(patch) => updateCrop(selectedCrop.id, patch)}
                studies={studies}
                studiesFailed={studiesFailed}
                categories={categories}
                filterOptions={filterOptions}
              />
            ) : null}

            {selectedBanner ? (
              <BannerDetail
                key={selectedBanner.id}
                banner={selectedBanner}
                crops={settings.crops}
                locale={locale}
                onLocaleChange={setLocale}
                onChange={(patch) => updateBanner(selectedBanner.id, patch)}
                onRemove={() => setRemoveBannerId(selectedBanner.id)}
                categories={categories}
                filterOptions={filterOptions}
              />
            ) : null}

            {selection.kind !== "hero" &&
            selection.kind !== "cta" &&
            selection.kind !== "categoryTexts" &&
            !selectedCrop &&
            !selectedBanner ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                {t("editor.selectHint")}
              </p>
            ) : null}
          </div>
        }
      />

      <Dialog open={bannerToRemove !== undefined} onOpenChange={(open) => !open && setRemoveBannerId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t("editor.removeBannerTitle", {
                name: bannerToRemove?.title.en || bannerToRemove?.id || "",
              })}
            </DialogTitle>
            <DialogDescription>{t("editor.removeBannerBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRemoveBannerId(null)}>
              {tCommon("cancel")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                if (removeBannerId) removeBanner(removeBannerId);
                setRemoveBannerId(null);
              }}
            >
              {tCommon("remove")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/* ------------------------------------------------------------------ */

function CropDetail({
  crop,
  locale,
  onLocaleChange,
  onChange,
  studies,
  studiesFailed,
  categories,
  filterOptions,
}: {
  crop: SolutionsPageCrop;
  locale: CmsLocale;
  onLocaleChange: (locale: CmsLocale) => void;
  onChange: (patch: Partial<SolutionsPageCrop>) => void;
  studies: CmsCaseStudy[];
  studiesFailed: boolean;
  categories: ShopCategory[];
  filterOptions: ShopFilterOptions;
}) {
  const t = useTranslations("admin.website.solutions");
  const tCommon = useTranslations("admin.common");
  const issues = cropIssues(crop);
  const isAll = crop.id === "all";

  const moveChallenge = (from: number, to: number) => {
    if (to < 0 || to >= crop.challenges.length) return;
    const next = [...crop.challenges];
    [next[from], next[to]] = [next[to]!, next[from]!];
    onChange({ challenges: next });
  };

  return (
    <>
      <DetailHeader
        title={crop.label.en || crop.id}
        subtitle={crop.id}
        issues={issues.map((issue) => t(`editor.issues.${issue}`))}
      />

      <Section title={t("editor.sectionTexts")} defaultOpen>
        <LocaleTabs
          idPrefix={`crop-${crop.id}-locale`}
          value={locale}
          onChange={onLocaleChange}
          incomplete={(loc) => anyMissing(cropTexts(crop), loc)}
        />
        <div className="grid gap-3 md:grid-cols-2">
          <LocalizedField
            id={`crop-${crop.id}-label`}
            label={t("chipLabel")}
            locale={locale}
            value={crop.label}
            onChange={(label) => onChange({ label })}
          />
          <LocalizedField
            id={`crop-${crop.id}-sector`}
            label={t("sectorTitle")}
            hint={isAll ? t("editor.notShownForAll") : undefined}
            locale={locale}
            value={crop.sectorTitle}
            onChange={(sectorTitle) => onChange({ sectorTitle })}
          />
        </div>
        <LocalizedField
          id={`crop-${crop.id}-description`}
          label={tCommon("description")}
          hint={isAll ? t("editor.notShownForAll") : undefined}
          locale={locale}
          rows={3}
          value={crop.description}
          onChange={(description) => onChange({ description })}
        />
      </Section>

      <Section
        title={t("editor.sectionChallenges")}
        count={`${crop.challenges.length}/${MAX_CHALLENGES}`}
        defaultOpen
      >
        <p className="text-xs text-muted-foreground">
          {isAll ? t("editor.notShownForAll") : t("challengesHint")}
        </p>
        {crop.challenges.length === 0 && !isAll ? (
          <p className="text-sm text-muted-foreground">{t("editor.issues.noChallenges")}</p>
        ) : null}
        <ol className="space-y-2">
          {crop.challenges.map((item, index) => {
            const inputId = `crop-${crop.id}-challenge-${index}`;
            return (
              <li key={index} className="flex items-center gap-1.5">
                <Label htmlFor={inputId} className="w-5 shrink-0 justify-end text-xs text-muted-foreground">
                  {index + 1}
                </Label>
                <Input
                  id={inputId}
                  value={item[locale] ?? ""}
                  aria-invalid={isMissing(item, locale) || undefined}
                  onChange={(event) =>
                    onChange({
                      challenges: crop.challenges.map((c, i) =>
                        i === index ? setLocalized(c, locale, event.target.value) : c
                      ),
                    })
                  }
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={index === 0}
                  aria-label={t("editor.moveUp")}
                  onClick={() => moveChallenge(index, index - 1)}
                >
                  <ArrowUp className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={index === crop.challenges.length - 1}
                  aria-label={t("editor.moveDown")}
                  onClick={() => moveChallenge(index, index + 1)}
                >
                  <ArrowDown className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t("removeChallenge")}
                  onClick={() =>
                    onChange({ challenges: crop.challenges.filter((_, i) => i !== index) })
                  }
                >
                  <Trash2 className="size-4" />
                </Button>
              </li>
            );
          })}
        </ol>
        {crop.challenges.length < MAX_CHALLENGES ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onChange({ challenges: [...crop.challenges, emptyLocalized()] })}
          >
            <Plus className="size-3.5" aria-hidden /> {t("addChallenge")}
          </Button>
        ) : null}
      </Section>

      <Section
        title={t("editor.sectionFeatured")}
        count={`${crop.featuredCaseStudyIds.length}/${MAX_FEATURED_CASE_STUDIES}`}
        defaultOpen
      >
        <FeaturedCaseStudiesField
          value={crop.featuredCaseStudyIds}
          studies={studies}
          loadFailed={studiesFailed}
          onChange={(featuredCaseStudyIds) => onChange({ featuredCaseStudyIds })}
        />
      </Section>

      <Section
        title={t("related.insights")}
        count={`${crop.featuredInsightIds.length}/${MAX_CATEGORY_RELATED}`}
      >
        <FeaturedInsightsField
          value={crop.featuredInsightIds}
          max={MAX_CATEGORY_RELATED}
          hint={t(crop.id === "all" ? "related.insightsHintAll" : "related.insightsHint", {
            max: MAX_CATEGORY_RELATED,
          })}
          onChange={(featuredInsightIds) => onChange({ featuredInsightIds })}
        />
      </Section>

      <Section title={t("editor.sectionShop")}>
        <ShopFilterTargetFields
          value={crop.shop}
          onChange={(shop) => onChange({ shop })}
          filterOptions={filterOptions}
          categories={categories}
        />
      </Section>
    </>
  );
}

function BannerDetail({
  banner,
  crops,
  locale,
  onLocaleChange,
  onChange,
  onRemove,
  categories,
  filterOptions,
}: {
  banner: SolutionsPageBanner;
  crops: SolutionsPageCrop[];
  locale: CmsLocale;
  onLocaleChange: (locale: CmsLocale) => void;
  onChange: (patch: Partial<SolutionsPageBanner>) => void;
  onRemove: () => void;
  categories: ShopCategory[];
  filterOptions: ShopFilterOptions;
}) {
  const t = useTranslations("admin.website.solutions");
  const tCommon = useTranslations("admin.common");
  const issues = bannerIssues(banner);
  const previewHref = buildShopHrefForSolution(banner.shop);
  const tagsId = `banner-${banner.id}-tags`;

  const setCropImage = (cropId: SolutionsBannerCropId, value: string) => {
    const cropImages = { ...(banner.cropImages ?? {}) };
    if (value.trim()) cropImages[cropId] = value;
    else delete cropImages[cropId];
    onChange({ cropImages });
  };

  return (
    <>
      <DetailHeader
        title={banner.title.en || tCommon("untitled")}
        subtitle={banner.id}
        issues={issues.map((issue) => t(`editor.issues.${issue}`))}
        actions={
          <Button type="button" size="sm" variant="destructive" onClick={onRemove}>
            <Trash2 className="size-3.5" aria-hidden /> {t("removeBanner")}
          </Button>
        }
      />

      <Section title={t("editor.sectionTexts")} defaultOpen>
        <LocaleTabs
          idPrefix={`banner-${banner.id}-locale`}
          value={locale}
          onChange={onLocaleChange}
          incomplete={(loc) => anyMissing(bannerTexts(banner), loc)}
        />
        <LocalizedField
          id={`banner-${banner.id}-title`}
          label={tCommon("title")}
          locale={locale}
          value={banner.title}
          onChange={(title) => onChange({ title })}
        />
        <Field id={tagsId} label={t("tagsOnePerLine")}>
          <Textarea
            id={tagsId}
            rows={3}
            value={banner.tags.map((tag) => tag[locale] || tag.en || "").join("\n")}
            onChange={(event) => {
              const lines = event.target.value
                .split("\n")
                .map((line) => line.trim())
                .filter(Boolean);
              onChange({
                tags: lines.map((line, tagIndex) =>
                  setLocalized(banner.tags[tagIndex] ?? emptyLocalized(), locale, line)
                ),
              });
            }}
          />
        </Field>
      </Section>

      <Section title={t("editor.sectionImages")} defaultOpen>
        <div className="space-y-1">
          <ImageField
            label={t("editor.defaultImage")}
            value={banner.image}
            onChange={(image) => onChange({ image })}
          />
          <p className="text-xs text-muted-foreground">{t("editor.defaultImageHint")}</p>
        </div>
        <div className="grid gap-4 xl:grid-cols-3">
          {BANNER_CROP_IDS.map((cropId) => {
            const cropLabel = crops.find((crop) => crop.id === cropId)?.label.en ?? cropId;
            return (
              <div key={cropId} className="space-y-1">
                <ImageField
                  label={t("editor.cropImage", { crop: cropLabel })}
                  value={banner.cropImages?.[cropId] ?? ""}
                  onChange={(url) => setCropImage(cropId, url)}
                  optional
                />
                <p className="text-xs text-muted-foreground">{t("editor.cropImageHint")}</p>
              </div>
            );
          })}
        </div>
      </Section>

      <Section title={t("editor.sectionShop")}>
        <ShopFilterTargetFields
          value={banner.shop}
          onChange={(shop) => onChange({ shop })}
          filterOptions={filterOptions}
          categories={categories}
        />
        <p className="text-xs text-muted-foreground">
          {t("editor.linkPreview")}:{" "}
          <code className="break-all rounded bg-muted px-1">{previewHref}</code>
        </p>
      </Section>
    </>
  );
}

/* ------------------------------------------------------------------ */

function ListGroup({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children: React.ReactNode;
}) {
  return (
    <section className="mb-2">
      <h3 className="flex items-center justify-between px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        <span>{title}</span>
        {count !== undefined ? <span>{count}</span> : null}
      </h3>
      <ul className="space-y-0.5">{children}</ul>
    </section>
  );
}

function ListItem({
  active,
  modified,
  title,
  subtitle,
  issues = [],
  onSelect,
  children,
}: {
  active: boolean;
  modified: boolean;
  title: string;
  subtitle?: string;
  issues?: string[];
  onSelect: () => void;
  children?: React.ReactNode;
}) {
  const tCommon = useTranslations("admin.common");
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        aria-current={active ? "true" : undefined}
        className={cn(
          "flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
          active ? "bg-oboya-blue/10 text-oboya-blue-dark" : "hover:bg-muted"
        )}
      >
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate font-medium">{title}</span>
            {modified ? (
              <span
                className="size-1.5 shrink-0 rounded-full bg-oboya-orange"
                role="img"
                aria-label={tCommon("unsavedChanges")}
                title={tCommon("unsavedChanges")}
              />
            ) : null}
          </span>
          {subtitle ? (
            <span className="block truncate text-[11px] text-muted-foreground">{subtitle}</span>
          ) : null}
          {children ? (
            <span className="mt-1 flex flex-wrap items-center gap-1">{children}</span>
          ) : null}
        </span>
        {issues.length > 0 ? (
          <AlertTriangle
            className="mt-0.5 size-4 shrink-0 text-oboya-yellow-dark"
            role="img"
            aria-label={issues.join(", ")}
          >
            <title>{issues.join(", ")}</title>
          </AlertTriangle>
        ) : null}
      </button>
    </li>
  );
}

function DetailHeader({
  title,
  subtitle,
  issues = [],
  actions,
}: {
  title: string;
  subtitle?: string;
  issues?: string[];
  actions?: React.ReactNode;
}) {
  const t = useTranslations("admin.website.solutions");
  return (
    <header className="space-y-2 border-b border-border/60 pb-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold text-oboya-blue-dark">{title}</h2>
          {subtitle ? (
            <p className="text-xs text-muted-foreground">
              <code className="rounded bg-muted px-1">{subtitle}</code>
            </p>
          ) : null}
        </div>
        {actions}
      </div>
      {issues.length > 0 ? (
        <details className="rounded-lg border border-oboya-yellow-dark/30 bg-oboya-yellow-light/15 px-3 py-2 text-xs text-oboya-blue-dark">
          <summary className="flex cursor-pointer items-center gap-1.5 font-medium">
            <AlertTriangle className="size-3.5 text-oboya-yellow-dark" aria-hidden />
            {t("editor.issuesTitle", { count: issues.length })}
          </summary>
          <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
            {issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </header>
  );
}

function Section({
  title,
  count,
  defaultOpen = false,
  children,
}: {
  title: string;
  count?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details open={defaultOpen} className="group rounded-xl border border-border/60">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-oboya-blue-dark hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
        <ChevronRight
          className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90"
          aria-hidden
        />
        <span className="flex-1">{title}</span>
        {count ? <span className="text-xs font-normal text-muted-foreground">{count}</span> : null}
      </summary>
      <div className="space-y-3 border-t border-border/60 px-4 pb-4 pt-3">{children}</div>
    </details>
  );
}

function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function LocalizedField({
  id,
  label,
  hint,
  locale,
  value,
  rows,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  locale: CmsLocale;
  value: LocalizedString;
  rows?: number;
  onChange: (next: LocalizedString) => void;
}) {
  const shared = {
    id,
    value: value[locale] ?? "",
    "aria-invalid": isMissing(value, locale) || undefined,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      onChange(setLocalized(value, locale, event.target.value)),
  };
  return (
    <Field id={id} label={label} hint={hint}>
      {rows ? <Textarea rows={rows} {...shared} /> : <Input {...shared} />}
    </Field>
  );
}

function LocaleTabs({
  idPrefix,
  value,
  onChange,
  incomplete,
}: {
  idPrefix: string;
  value: CmsLocale;
  onChange: (locale: CmsLocale) => void;
  incomplete: (locale: CmsLocale) => boolean;
}) {
  const t = useTranslations("admin.website.solutions");
  const tCommon = useTranslations("admin.common");
  return (
    <div
      role="tablist"
      aria-label={tCommon("language")}
      className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border/60 bg-muted/40 p-1"
    >
      {CMS_LOCALES.map((loc, index) => {
        const active = value === loc.value;
        const missing = incomplete(loc.value);
        return (
          <button
            key={loc.value}
            id={`${idPrefix}-${loc.value}`}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            title={missing ? t("editor.untranslated") : undefined}
            onClick={() => onChange(loc.value)}
            onKeyDown={(event) => {
              const keys = ["ArrowRight", "ArrowLeft", "Home", "End"];
              if (!keys.includes(event.key)) return;
              event.preventDefault();
              const n = CMS_LOCALES.length;
              const nextIndex =
                event.key === "Home"
                  ? 0
                  : event.key === "End"
                    ? n - 1
                    : event.key === "ArrowRight"
                      ? (index + 1) % n
                      : (index - 1 + n) % n;
              const next = CMS_LOCALES[nextIndex]!.value;
              onChange(next);
              document.getElementById(`${idPrefix}-${next}`)?.focus();
            }}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              active
                ? "bg-white text-oboya-blue-dark shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {loc.label}
            {missing ? (
              <>
                <span className="size-1.5 rounded-full bg-oboya-yellow-dark" aria-hidden />
                <span className="sr-only">{t("editor.untranslated")}</span>
              </>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
