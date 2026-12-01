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
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Button, buttonVariants } from "@/components/ui/button";
import { BLOG_CROP_IDS, type CmsBlogPost } from "@/lib/cms/repositories/blog-repository";
import type { BlogAuthor } from "@/lib/cms/repositories/blog-authors-repository";
import {
  categoriesForScope,
  type BlogCategory,
  type BlogCategoryScope,
} from "@/lib/cms/repositories/blog-categories-repository";
import type { CmsLocale, CmsStatus } from "@/lib/cms/types";
import {
  isoToDateInput,
  publishedDateToIso,
  slugify,
} from "@/lib/cms/slugify";
import { usePendingApprovalNotice } from "@/components/admin/approvals/use-pending-approval-notice";
import { PendingChangeBanner } from "@/components/admin/approvals/PendingChangeBanner";

function emptyPost(
  authors: BlogAuthor[],
  categories: BlogCategory[],
  scope: BlogCategoryScope
): CmsBlogPost {
  return {
    id: `post-${Date.now()}`,
    slug: "",
    title: emptyLocalizedString(),
    excerpt: emptyLocalizedString(),
    body: emptyLocalizedString(),
    author: authors[0]?.name ?? "",
    categoryId: (categoriesForScope(categories, scope)[0] ?? categories[0])?.id ?? "general",
    featuredImage: "",
    relatedPostIds: [],
    crops: [],
    featured: false,
    status: "draft",
    seo: { title: emptyLocalizedString(), description: emptyLocalizedString() },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export function BlogPostEditor({ scope }: { scope: BlogCategoryScope }) {
  const base = scope === "news" ? "/admin/blog/news" : "/admin/blog/posts";
  const t = useTranslations("admin.blog.postEditor");
  const tCommon = useTranslations("admin.common");
  const tCat = useTranslations("admin.blog.categories");
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;
  const isNew = id === "new";

  const [categories, setCategories] = useState<BlogCategory[]>([]);
  const [authors, setAuthors] = useState<BlogAuthor[]>([]);
  const [post, setPost] = useState<CmsBlogPost | null>(null);
  const [locale, setLocale] = useState<CmsLocale>("en");
  const [loading, setLoading] = useState(true);
  const [slugTouched, setSlugTouched] = useState(false);
  const notifyPending = usePendingApprovalNotice();

  useEffect(() => {
    void (async () => {
      try {
        const [postRes, catsRes, authorsRes] = await Promise.all([
          isNew
            ? Promise.resolve(null)
            : fetch(`/api/cms/blog-posts?id=${encodeURIComponent(id)}`),
          fetch("/api/cms/blog-categories"),
          fetch("/api/cms/blog-authors"),
        ]);
        const cats = (await catsRes.json()) as BlogCategory[];
        const auths = (await authorsRes.json()) as BlogAuthor[];
        setCategories(Array.isArray(cats) ? cats : []);
        setAuthors(Array.isArray(auths) ? auths : []);
        if (isNew) {
          setPost(emptyPost(Array.isArray(auths) ? auths : [], Array.isArray(cats) ? cats : [], scope));
        } else {
          if (!postRes || !postRes.ok) {
            toast.error(t("notFound"));
            router.push(base);
            return;
          }
          const existing = (await postRes.json()) as CmsBlogPost;
          if (!existing?.id) {
            toast.error(t("notFound"));
            router.push(base);
            return;
          }
          setPost(existing);
          setSlugTouched(Boolean(existing.slug));
        }
      } catch {
        toast.error(t("loadFailed"));
      } finally {
        setLoading(false);
      }
    })();
  }, [id, isNew, router, t, base, scope]);

  if (loading || !post) {
    return <FormSkeleton />;
  }

  const handleSave = async () => {
    const slug =
      slugify(post.slug) ||
      slugify(post.title.en) ||
      slugify(post.id) ||
      `post-${Date.now()}`;
    const toSave: CmsBlogPost = {
      ...post,
      slug,
      scheduledAt: undefined,
      publishedAt:
        post.status === "published"
          ? post.publishedAt || publishedDateToIso(new Date().toISOString().slice(0, 10))
          : post.publishedAt,
    };
    try {
      const res = await fetch("/api/cms/blog-posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(toSave),
      });
      if (!res.ok) throw new Error(tCommon("saveFailed"));
      if (!notifyPending(await res.json().catch(() => null))) toast.success(t("saved"));
      router.push(base);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : tCommon("couldNotSave"));
    }
  };

  return (
    <div>
      <AdminPageHeader
        title={isNew ? t("newPost") : post.title.en || post.slug}
        actions={
          <div className="flex gap-2">
            <Link
              href={base}
              className={buttonVariants({ variant: "outline", className: "rounded-full" })}
            >
              {tCommon("back")}
            </Link>
            <Button
              onClick={() => void handleSave()}
              className="rounded-full bg-oboya-green hover:bg-oboya-green/90"
            >
              {t("savePost")}
            </Button>
          </div>
        }
      />

      {!isNew ? <PendingChangeBanner entityType="blog_post" entityId={post.id} /> : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>{t("contentPanel")}</CardTitle>
            </CardHeader>
            <CardContent>
              <LocaleFieldTabs value={locale} onChange={setLocale}>
                {(loc) => (
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <Label>{tCommon("title")}</Label>
                      <Input
                        value={post.title[loc]}
                        onChange={(e) => {
                          const title = { ...post.title, [loc]: e.target.value };
                          const next: CmsBlogPost = { ...post, title };
                          if (loc === "en" && !slugTouched) {
                            next.slug = slugify(e.target.value);
                          }
                          setPost(next);
                        }}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>{t("excerpt")}</Label>
                      <textarea
                        value={post.excerpt[loc]}
                        onChange={(e) =>
                          setPost({
                            ...post,
                            excerpt: { ...post.excerpt, [loc]: e.target.value },
                          })
                        }
                        rows={3}
                        className="w-full rounded-lg border border-input px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>{t("content")}</Label>
                      <RichTextEditor
                        value={post.body[loc]}
                        onChange={(html) =>
                          setPost({
                            ...post,
                            body: { ...post.body, [loc]: html },
                          })
                        }
                      />
                    </div>
                  </div>
                )}
              </LocaleFieldTabs>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>{t("settingsPanel")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label>{tCommon("slug")}</Label>
                <Input
                  value={post.slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setPost({ ...post, slug: slugify(e.target.value) });
                  }}
                  placeholder={t("slugPlaceholder")}
                />
                <p className="text-xs text-muted-foreground">{t("slugHint")}</p>
              </div>
              <div className="space-y-1.5">
                <Label>{tCommon("status")}</Label>
                <select
                  value={post.status === "scheduled" ? "draft" : post.status}
                  onChange={(e) =>
                    setPost({ ...post, status: e.target.value as CmsStatus })
                  }
                  className="h-8 w-full rounded-lg border border-input px-2.5 text-sm"
                >
                  <option value="draft">{tCommon("draft")}</option>
                  <option value="published">{tCommon("published")}</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>{t("publishedDate")}</Label>
                <Input
                  type="date"
                  value={isoToDateInput(post.publishedAt)}
                  onChange={(e) =>
                    setPost({
                      ...post,
                      publishedAt: e.target.value
                        ? publishedDateToIso(e.target.value)
                        : undefined,
                    })
                  }
                />
                <p className="text-xs text-muted-foreground">{t("publishedDateHint")}</p>
              </div>
              <ImageField
                label={t("featuredImage")}
                value={post.featuredImage ?? ""}
                onChange={(url) => setPost({ ...post, featuredImage: url })}
                optional
              />
              <div className="space-y-1.5">
                <Label>{tCommon("author")}</Label>
                <select
                  value={post.author}
                  onChange={(e) => setPost({ ...post, author: e.target.value })}
                  className="h-8 w-full rounded-lg border border-input px-2.5 text-sm"
                >
                  {authors.map((a) => (
                    <option key={a.id} value={a.name}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>{tCommon("category")}</Label>
                <select
                  value={post.categoryId}
                  onChange={(e) => setPost({ ...post, categoryId: e.target.value })}
                  className="h-8 w-full rounded-lg border border-input px-2.5 text-sm"
                >
                  {(scope === "news" ? (["news"] as const) : (["blog"] as const)).map((sc) => (
                    <optgroup key={sc} label={tCat(`scope.${sc}`)}>
                      {categoriesForScope(categories, sc).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name.en}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>{t("crops")}</Label>
                {BLOG_CROP_IDS.map((crop) => (
                  <label key={crop} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={post.crops.includes(crop)}
                      onCheckedChange={(on) =>
                        setPost({
                          ...post,
                          crops: on
                            ? BLOG_CROP_IDS.filter((c) => c === crop || post.crops.includes(c))
                            : post.crops.filter((c) => c !== crop),
                        })
                      }
                    />
                    {t(`cropOptions.${crop}`)}
                  </label>
                ))}
                <p className="text-xs text-muted-foreground">{t("cropsHint")}</p>
              </div>
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <Switch
                    checked={post.featured}
                    onCheckedChange={(on) => setPost({ ...post, featured: on })}
                  />
                  {t("featured")}
                </label>
                <p className="text-xs text-muted-foreground">{t("featuredHint")}</p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
      <EditorGuard dirty onSave={() => void handleSave()} />
    </div>
  );
}
