"use client";

import { ExternalLink, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CMS_LOCALES, normalizeExternalUrl } from "@/lib/cms/news-external";
import type { CmsBlogPost } from "@/lib/cms/repositories/blog-repository";
import type { LinkPreview } from "@/lib/cms/server/link-preview.server";
import type { CmsLocale } from "@/lib/cms/types";

type Extracted = Pick<LinkPreview, "title" | "description" | "suggestedLocale">;
const OTHER = "other";

/** Card for external-link items: URL, fetch, outlet, source language and the extracted text. */
export function ExternalLinkFields({
  post,
  onChange,
  duplicateWarning,
  onFetched,
}: {
  post: CmsBlogPost;
  /** Accepts an updater so async results never overwrite edits made while fetching. */
  onChange: (next: CmsBlogPost | ((prev: CmsBlogPost) => CmsBlogPost)) => void;
  duplicateWarning: (slug: string) => void;
  /** Called with the locale that received the extracted text (or null) so the editor can switch to it. */
  onFetched: (locale: CmsLocale | null) => void;
}) {
  const t = useTranslations("admin.blog.postEditor.external");
  const [fetching, setFetching] = useState(false);
  const [extracted, setExtracted] = useState<Extracted | null>(null);
  const [chosenLocale, setChosenLocale] = useState<CmsLocale | typeof OTHER | "">("");

  const copyTo = (locale: CmsLocale, field: "title" | "excerpt", text: string) => {
    const current = (field === "title" ? post.title : post.excerpt)[locale];
    if (current.trim() && current !== text && !window.confirm(t("overwriteConfirm", { locale }))) return;
    const target = { ...(field === "title" ? post.title : post.excerpt), [locale]: text };
    onChange({ ...post, [field]: target });
  };

  const fetchData = async () => {
    const url = normalizeExternalUrl(post.externalUrl);
    if (!url) {
      toast.error(t("invalidUrl"));
      return;
    }
    setFetching(true);
    try {
      const res = await fetch("/api/cms/blog-posts/preview-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      if (res.status === 429) {
        toast.error(t("rateLimited"));
        return;
      }
      if (!res.ok) {
        toast.error(t("fetchFailed"));
        return;
      }
      const data = (await res.json()) as LinkPreview;
      setExtracted({ title: data.title, description: data.description, suggestedLocale: data.suggestedLocale });
      const locale = data.suggestedLocale ?? (chosenLocale && chosenLocale !== OTHER ? chosenLocale : null);
      // Extracted text goes only into the source language, and only into empty fields.
      onChange((cur) => {
        const next: CmsBlogPost = {
          ...cur,
          externalUrl: url,
          sourceName: cur.sourceName?.trim() ? cur.sourceName : data.siteName,
          sourceLanguage: data.language ?? cur.sourceLanguage,
          publishedAt: cur.publishedAt || data.publishedAt || undefined,
          featuredImage: cur.featuredImage || data.image?.url || "",
          imageSourceUrl: data.imageSourceUrl ?? cur.imageSourceUrl,
        };
        if (locale) {
          if (!cur.title[locale].trim() && data.title) next.title = { ...cur.title, [locale]: data.title };
          if (!cur.excerpt[locale].trim() && data.description) {
            next.excerpt = { ...cur.excerpt, [locale]: data.description };
          }
        }
        return next;
      });
      onFetched(locale);
      if (data.duplicateOf && data.duplicateOf.id !== post.id) duplicateWarning(data.duplicateOf.slug);
      if (!data.imageImportAllowed && data.imageSourceUrl) toast.warning(t("imageManual"));
      else if (data.imageError) toast.warning(t("imageImportFailed", { error: data.imageError }));
      else toast.success(t("fetched"));
    } catch {
      toast.error(t("fetchFailed"));
    } finally {
      setFetching(false);
    }
  };

  const href = normalizeExternalUrl(post.externalUrl);
  const needsChoice = extracted && !extracted.suggestedLocale;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("cardTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="external-url">{t("urlLabel")}</Label>
          <div className="flex gap-2">
            <Input
              id="external-url"
              type="url"
              inputMode="url"
              value={post.externalUrl ?? ""}
              onChange={(e) => onChange({ ...post, externalUrl: e.target.value })}
              placeholder="https://"
            />
            <Button type="button" variant="outline" disabled={fetching} onClick={() => void fetchData()}>
              {fetching ? <Loader2 className="size-4 animate-spin" /> : null}
              {fetching ? t("fetching") : t("fetch")}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">{t("urlHint")}</p>
          {href ? (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-oboya-blue underline"
            >
              <ExternalLink className="size-3" />
              {t("openOriginal")}
            </a>
          ) : null}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="external-source">{t("sourceName")}</Label>
            <Input
              id="external-source"
              maxLength={120}
              value={post.sourceName ?? ""}
              onChange={(e) => onChange({ ...post, sourceName: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="external-lang">{t("sourceLanguage")}</Label>
            <select
              id="external-lang"
              value={
                needsChoice
                  ? chosenLocale
                  : CMS_LOCALES.includes(post.sourceLanguage as CmsLocale)
                    ? (post.sourceLanguage as string)
                    : post.sourceLanguage
                      ? OTHER
                      : ""
              }
              onChange={(e) => {
                const v = e.target.value as CmsLocale | typeof OTHER | "";
                setChosenLocale(v);
                const next = { ...post, sourceLanguage: v && v !== OTHER ? v : post.sourceLanguage };
                if (needsChoice && v && v !== OTHER) {
                  // The admin just named the source language: fill its empty fields now.
                  if (!post.title[v].trim() && extracted.title) next.title = { ...post.title, [v]: extracted.title };
                  if (!post.excerpt[v].trim() && extracted.description) {
                    next.excerpt = { ...post.excerpt, [v]: extracted.description };
                  }
                  onFetched(v);
                }
                onChange(next);
              }}
              className="h-8 w-full rounded-lg border border-input px-2.5 text-sm"
            >
              <option value="">—</option>
              {CMS_LOCALES.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
              <option value={OTHER}>{t("sourceLanguageOther")}</option>
            </select>
          </div>
        </div>
        {needsChoice && !chosenLocale ? (
          <p className="text-xs text-oboya-yellow-dark">{t("sourceLanguageChoose")}</p>
        ) : null}
        {extracted ? (
          <div className="space-y-3 rounded-lg border border-border/60 bg-muted/30 p-3">
            <p className="text-sm font-medium text-oboya-blue-dark">{t("extractedPanel")}</p>
            {(
              [
                ["title", t("extractedTitle"), extracted.title],
                ["excerpt", t("extractedSummary"), extracted.description],
              ] as const
            ).map(([field, label, text]) => (
              <div key={field} className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">{label}</p>
                <p className="text-sm">{text || "—"}</p>
                {text ? (
                  <div className="flex flex-wrap gap-1.5">
                    {CMS_LOCALES.map((l) => (
                      <Button key={l} type="button" size="xs" variant="outline" onClick={() => copyTo(l, field, text)}>
                        {t("copyToLocale", { locale: l })}
                      </Button>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
