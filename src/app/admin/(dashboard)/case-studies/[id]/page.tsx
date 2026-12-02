"use client";

import { useTranslations } from "next-intl";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/layout/AdminPageHeader";
import { EditorGuard, FormSkeleton } from "@/components/admin/common";
import { RichTextEditor } from "@/components/admin/editors/RichTextEditor";
import { LocaleFieldTabs, emptyLocalizedString } from "@/components/admin/forms/LocaleFieldTabs";
import { ImageField } from "@/components/admin/media/ImageField";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { RegionsField } from "@/components/admin/RegionsField";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  RESULT_BULLETS_MAX,
  RESULT_BULLET_MAX_LENGTH,
  type CaseStudyRegion,
  type CmsCaseStudy,
} from "@/lib/cms/repositories/case-studies-repository";
import type { CmsLocale, CmsStatus } from "@/lib/cms/types";
import { usePendingApprovalNotice } from "@/components/admin/approvals/use-pending-approval-notice";
import { PendingChangeBanner } from "@/components/admin/approvals/PendingChangeBanner";

const REGIONS: CaseStudyRegion[] = ["europe", "americas", "asia", "other"];

function emptyStudy(): CmsCaseStudy {
  return {
    id: `case-${Date.now()}`,
    slug: "",
    title: emptyLocalizedString(),
    excerpt: emptyLocalizedString(),
    metric: emptyLocalizedString(),
    challenge: emptyLocalizedString(),
    solution: emptyLocalizedString(),
    implementation: emptyLocalizedString(),
    results: emptyLocalizedString(),
    resultBullets: [],
    client: "",
    timeline: emptyLocalizedString(),
    industry: "",
    country: "",
    region: "other",
    segment: "",
    coverImage: "",
    images: ["", ""],
    gallery: [],
    downloads: [],
    testimonial: {
      quote: emptyLocalizedString(),
      author: emptyLocalizedString(),
      company: emptyLocalizedString(),
    },
    status: "draft",
    seo: { title: emptyLocalizedString(), description: emptyLocalizedString() },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export default function CaseStudyEditPage() {
  const t = useTranslations("admin.caseStudies.editor");
  const tCommon = useTranslations("admin.common");
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;
  const isNew = id === "new";

  const [study, setStudy] = useState<CmsCaseStudy | null>(
    isNew ? emptyStudy() : null
  );
  const [locale, setLocale] = useState<CmsLocale>("en");
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const notifyPending = usePendingApprovalNotice();

  useEffect(() => {
    if (isNew) return;
    void (async () => {
      try {
        const res = await fetch(
          `/api/cms/case-studies?id=${encodeURIComponent(id)}`
        );
        if (!res.ok) throw new Error(tCommon("loadFailed"));
        const existing = (await res.json()) as CmsCaseStudy;
        if (!existing?.id) {
          toast.error(t("notFound"));
          router.push("/admin/case-studies");
          return;
        }
        setStudy({
          ...existing,
          metric: existing.metric ?? emptyLocalizedString(),
          resultBullets: existing.resultBullets ?? [],
          implementation: existing.implementation ?? emptyLocalizedString(),
          timeline: existing.timeline ?? emptyLocalizedString(),
          client: existing.client ?? "",
          images: existing.images?.length ? existing.images : ["", ""],
          testimonial: existing.testimonial ?? {
            quote: emptyLocalizedString(),
            author: emptyLocalizedString(),
            company: emptyLocalizedString(),
          },
        });
      } catch {
        toast.error(t("loadFailed"));
      } finally {
        setLoading(false);
      }
    })();
  }, [id, isNew, router, t, tCommon]);

  const handleSave = async () => {
    if (!study) return;
    setSaving(true);
    try {
      const res = await fetch("/api/cms/case-studies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(study),
      });
      if (!res.ok) throw new Error(tCommon("saveFailed"));
      if (!notifyPending(await res.json().catch(() => null))) toast.success(t("saved"));
      router.push("/admin/case-studies");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : tCommon("couldNotSave"));
    } finally {
      setSaving(false);
    }
  };

  if (loading || !study) {
    return <FormSkeleton />;
  }

  const setImageAt = (index: number, url: string) => {
    const next = [...study.images];
    while (next.length <= index) next.push("");
    next[index] = url;
    setStudy({ ...study, images: next });
  };

  const bullets = study.resultBullets ?? [];
  const setBullets = (next: typeof bullets) => setStudy({ ...study, resultBullets: next });
  const moveBullet = (i: number, dir: -1 | 1) => {
    const next = [...bullets];
    [next[i], next[i + dir]] = [next[i + dir], next[i]];
    setBullets(next);
  };

  return (
    <div>
      <AdminPageHeader
        title={isNew ? t("new") : study.title.en}
        actions={
          <div className="flex gap-2">
            <Link
              href="/admin/case-studies"
              className={buttonVariants({ variant: "outline", className: "rounded-full" })}
            >
              {tCommon("back")}
            </Link>
            <Button
              onClick={() => void handleSave()}
              disabled={saving}
              className="rounded-full bg-oboya-green hover:bg-oboya-green/90"
            >
              {saving ? tCommon("saving") : tCommon("save")}
            </Button>
          </div>
        }
      />

      {!isNew ? <PendingChangeBanner entityType="case_study" entityId={study.id} /> : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{t("content")}</CardTitle>
          </CardHeader>
          <CardContent>
            <LocaleFieldTabs value={locale} onChange={setLocale}>
              {(loc) => (
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <Label>{tCommon("title")}</Label>
                    <Input
                      value={study.title[loc]}
                      onChange={(e) =>
                        setStudy({ ...study, title: { ...study.title, [loc]: e.target.value } })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>{t("outcomeMetric")}</Label>
                    <Input
                      value={study.metric[loc]}
                      onChange={(e) =>
                        setStudy({ ...study, metric: { ...study.metric, [loc]: e.target.value } })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>{t("excerpt")}</Label>
                    <Textarea
                      value={study.excerpt[loc]}
                      onChange={(e) =>
                        setStudy({ ...study, excerpt: { ...study.excerpt, [loc]: e.target.value } })
                      }
                      rows={3}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>{t("timeline")}</Label>
                    <Input
                      value={study.timeline[loc]}
                      onChange={(e) =>
                        setStudy({
                          ...study,
                          timeline: { ...study.timeline, [loc]: e.target.value },
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>{t("challenge")}</Label>
                    <RichTextEditor
                      value={study.challenge[loc]}
                      onChange={(html) =>
                        setStudy({
                          ...study,
                          challenge: { ...study.challenge, [loc]: html },
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>{t("solution")}</Label>
                    <RichTextEditor
                      value={study.solution[loc]}
                      onChange={(html) =>
                        setStudy({
                          ...study,
                          solution: { ...study.solution, [loc]: html },
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>{t("implementation")}</Label>
                    <RichTextEditor
                      value={study.implementation[loc]}
                      onChange={(html) =>
                        setStudy({
                          ...study,
                          implementation: { ...study.implementation, [loc]: html },
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>{t("results")}</Label>
                    <RichTextEditor
                      value={study.results[loc]}
                      onChange={(html) =>
                        setStudy({
                          ...study,
                          results: { ...study.results, [loc]: html },
                        })
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>{t("bullets")}</Label>
                    <p className="text-xs text-muted-foreground">{t("bulletsHint")}</p>
                    {bullets.map((item, i) => (
                      <div key={i} className="flex items-center gap-1.5">
                        <Input
                          value={item[loc]}
                          maxLength={RESULT_BULLET_MAX_LENGTH}
                          onChange={(e) =>
                            setBullets(bullets.map((b, j) => (j === i ? { ...b, [loc]: e.target.value } : b)))
                          }
                        />
                        <Button type="button" variant="outline" size="sm" disabled={i === 0} aria-label={t("bulletUp")} onClick={() => moveBullet(i, -1)}>
                          ↑
                        </Button>
                        <Button type="button" variant="outline" size="sm" disabled={i === bullets.length - 1} aria-label={t("bulletDown")} onClick={() => moveBullet(i, 1)}>
                          ↓
                        </Button>
                        <Button type="button" variant="outline" size="sm" aria-label={t("bulletRemove")} onClick={() => setBullets(bullets.filter((_, j) => j !== i))}>
                          ×
                        </Button>
                      </div>
                    ))}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={bullets.length >= RESULT_BULLETS_MAX}
                      onClick={() => setBullets([...bullets, emptyLocalizedString()])}
                    >
                      {t("bulletAdd")}
                    </Button>
                  </div>
                  <div className="space-y-1.5">
                    <Label>{t("clientQuote")}</Label>
                    <Textarea
                      value={study.testimonial.quote[loc]}
                      onChange={(e) =>
                        setStudy({
                          ...study,
                          testimonial: {
                            ...study.testimonial,
                            quote: {
                              ...study.testimonial.quote,
                              [loc]: e.target.value,
                            },
                          },
                        })
                      }
                      rows={4}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>{t("authorName")}</Label>
                    <Input
                      value={study.testimonial.author[loc]}
                      onChange={(e) =>
                        setStudy({
                          ...study,
                          testimonial: {
                            ...study.testimonial,
                            author: { ...study.testimonial.author, [loc]: e.target.value },
                          },
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>{tCommon("company")}</Label>
                    <Input
                      value={study.testimonial.company[loc]}
                      onChange={(e) =>
                        setStudy({
                          ...study,
                          testimonial: {
                            ...study.testimonial,
                            company: { ...study.testimonial.company, [loc]: e.target.value },
                          },
                        })
                      }
                    />
                  </div>
                </div>
              )}
            </LocaleFieldTabs>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>{t("metadata")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label>{tCommon("slug")}</Label>
                <Input
                  value={study.slug}
                  onChange={(e) => setStudy({ ...study, slug: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>{t("client")}</Label>
                <Input
                  value={study.client}
                  onChange={(e) => setStudy({ ...study, client: e.target.value })}
                />
              </div>
              <ImageField
                label={t("coverImage")}
                value={study.coverImage}
                onChange={(url) => setStudy({ ...study, coverImage: url })}
                optional
              />
              <ImageField
                label={t("storyImage1")}
                value={study.images[0] ?? ""}
                onChange={(url) => setImageAt(0, url)}
                optional
              />
              <ImageField
                label={t("storyImage2")}
                value={study.images[1] ?? ""}
                onChange={(url) => setImageAt(1, url)}
                optional
              />
              <div className="space-y-1.5">
                <Label>{tCommon("country")}</Label>
                <Input
                  value={study.country}
                  onChange={(e) => setStudy({ ...study, country: e.target.value })}
                />
              </div>
              <RegionsField value={study.regions} onChange={(regions) => setStudy({ ...study, regions })} />
              <div className="space-y-1.5">
                <Label>{t("industry")}</Label>
                <Input
                  value={study.industry}
                  onChange={(e) => setStudy({ ...study, industry: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>{t("region")}</Label>
                <select
                  value={study.region}
                  onChange={(e) =>
                    setStudy({ ...study, region: e.target.value as CaseStudyRegion })
                  }
                  className="h-8 w-full rounded-lg border border-input px-2.5 text-sm capitalize"
                >
                  {REGIONS.map((region) => (
                    <option key={region} value={region}>
                      {region}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>{tCommon("status")}</Label>
                <select
                  value={study.status}
                  onChange={(e) =>
                    setStudy({ ...study, status: e.target.value as CmsStatus })
                  }
                  className="h-8 w-full rounded-lg border border-input px-2.5 text-sm"
                >
                  <option value="draft">{t("draft")}</option>
                  <option value="published">{t("published")}</option>
                  <option value="archived">{t("archived")}</option>
                </select>
              </div>
            </CardContent>
          </Card>

        </div>
      </div>
      <EditorGuard dirty saving={saving} onSave={() => void handleSave()} />
    </div>
  );
}
