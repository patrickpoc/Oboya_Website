"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Can } from "@/components/admin/permissions/Can";
import { ExternalLink, GripVertical, Pencil, Plus, Settings, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/layout/AdminPageHeader";
import { EmptyState, ListSkeleton, SearchInput, StatusPill, type PillTone } from "@/components/admin/common";
import { buttonVariants } from "@/components/ui/button";
import { categoriesForScope, type BlogCategory, type BlogCategoryScope } from "@/lib/cms/repositories/blog-categories-repository";
import type { CmsBlogPost } from "@/lib/cms/repositories/blog-repository";
import { sortBlogPostsForDisplay } from "@/lib/cms/repositories/blog-repository";
import { useRegionsSummary } from "@/components/admin/RegionsField";
import { cn } from "@/lib/utils";
import { CMS_LOCALES } from "@/lib/cms/news-external";
import { usePendingApprovalNotice } from "@/components/admin/approvals/use-pending-approval-notice";

export function BlogPostsList({ scope }: { scope: BlogCategoryScope }) {
  const isNews = scope === "news";
  const base = isNews ? "/admin/blog/news" : "/admin/blog/posts";
  const t = useTranslations("admin.blog.posts");
  const tNews = useTranslations("admin.blog.newsPosts");
  const tCommon = useTranslations("admin.common");
  const regionsSummary = useRegionsSummary();
  const [posts, setPosts] = useState<CmsBlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newsIds, setNewsIds] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [savingOrder, setSavingOrder] = useState(false);
  const notifyPending = usePendingApprovalNotice();

  const load = async () => {
    const res = await fetch("/api/cms/blog-posts?fields=list");
    if (!res.ok) throw new Error(tCommon("loadFailed"));
    const [data, cats] = await Promise.all([
      res.json() as Promise<CmsBlogPost[]>,
      fetch("/api/cms/blog-categories")
        .then((r) => (r.ok ? (r.json() as Promise<BlogCategory[]>) : []))
        .catch(() => [] as BlogCategory[]),
    ]);
    const categories = Array.isArray(cats) ? cats : [];
    setNewsIds(new Set(categoriesForScope(categories, "news").map((c) => c.id)));
    setPosts(sortBlogPostsForDisplay(Array.isArray(data) ? data : []));
  };

  useEffect(() => {
    void (async () => {
      try {
        await load();
      } catch {
        setError(t("loadFailed"));
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initial load
  }, []);

  const handleDelete = async (id: string) => {
    if (!window.confirm(t("deleteConfirm"))) return;
    try {
      const res = await fetch(`/api/cms/blog-posts?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error(tCommon("deleteFailed"));
      const payload = await res.json().catch(() => null);
      await load();
      if (!notifyPending(payload)) toast.success(t("deleted"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : tCommon("couldNotDelete"));
    }
  };

  const persistOrder = async (next: CmsBlogPost[]) => {
    setSavingOrder(true);
    try {
      const res = await fetch("/api/cms/blog-posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reorder",
          orderedIds: next.map((post) => post.id),
        }),
      });
      if (!res.ok) throw new Error(t("reorderFailed"));
      const payload = (await res.json()) as { posts?: CmsBlogPost[] };
      if (Array.isArray(payload.posts)) {
        setPosts(sortBlogPostsForDisplay(payload.posts));
      }
      toast.success(t("reorderSaved"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("reorderFailed"));
      await load();
    } finally {
      setSavingOrder(false);
    }
  };

  const movePost = (fromId: string, toId: string) => {
    if (fromId === toId) return;
    setPosts((current) => {
      const fromIndex = current.findIndex((post) => post.id === fromId);
      const toIndex = current.findIndex((post) => post.id === toId);
      if (fromIndex < 0 || toIndex < 0) return current;
      const next = [...current];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      void persistOrder(next);
      return next;
    });
  };

  const orderedHint = useMemo(
    () => t("reorderHint"),
    [t]
  );
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const scoped = posts.filter((post) => newsIds.has(post.categoryId) === isNews);
    if (!q) return scoped;
    return scoped.filter((post) =>
      `${post.title.en} ${post.slug} ${post.status}`.toLowerCase().includes(q)
    );
  }, [posts, query, newsIds, isNews]);
  const statusTone = (status: string): PillTone => {
    if (status === "published") return "success";
    if (status === "scheduled") return "info";
    if (status === "archived") return "muted";
    return "warning";
  };

  return (
    <div>
      <AdminPageHeader
        title={isNews ? tNews("title") : t("title")}
        description={isNews ? tNews("description") : t("description")}
        actions={
          <div className="flex gap-2">
            {isNews ? (
              <Can module="website" action="view">
                <Link
                  href="/admin/website/news"
                  className={buttonVariants({ variant: "outline", className: "gap-1.5 rounded-full" })}
                >
                  <Settings className="size-4" />
                  {tNews("pageSettings")}
                </Link>
              </Can>
            ) : null}
            {isNews ? (
              <Link
                href={`${base}/new?type=external`}
                className={buttonVariants({ variant: "outline", className: "gap-1.5 rounded-full" })}
              >
                <ExternalLink className="size-4" />
                {tNews("newExternalLink")}
              </Link>
            ) : null}
            <Link
              href={`${base}/new`}
              className={buttonVariants({
                className: "gap-1.5 rounded-full bg-oboya-green text-white hover:bg-oboya-green/90",
              })}
            >
              <Plus className="size-4" />
              {isNews ? tNews("newArticle") : t("addPost")}
            </Link>
          </div>
        }
      />
      {loading ? (
        <ListSkeleton />
      ) : error ? (
        <EmptyState title={error} />
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">{orderedHint}</p>
          <SearchInput value={query} onChange={setQuery} />
          {filtered.length === 0 ? (
            <EmptyState title={tCommon("noRecords")} />
          ) : (
          <ul className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border/60 bg-white">
            {filtered.map((post) => (
              <li
                key={post.id}
                draggable
                onDragStart={() => setDraggingId(post.id)}
                onDragEnd={() => setDraggingId(null)}
                onDragOver={(event) => {
                  event.preventDefault();
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  if (draggingId) movePost(draggingId, post.id);
                  setDraggingId(null);
                }}
                className={cn(
                  "flex items-center gap-3 px-3 py-3 transition-colors",
                  draggingId === post.id && "bg-oboya-blue-light/10",
                  savingOrder && "opacity-70"
                )}
              >
                <span
                  className="inline-flex cursor-grab text-muted-foreground active:cursor-grabbing"
                  aria-label={t("dragHandle", { title: post.title.en || post.slug })}
                >
                  <GripVertical className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-oboya-blue-dark">
                    {post.title.en || post.slug}
                  </p>
                  <p className="truncate font-mono text-xs text-muted-foreground">
                    {post.kind === "external" ? (post.sourceName ?? post.externalUrl ?? "") : `/${post.slug}`}
                  </p>
                </div>
                {post.kind === "external" ? (
                  <>
                    <StatusPill tone="info">{tNews("externalBadge")}</StatusPill>
                    {CMS_LOCALES.some((l) => !post.title?.[l]?.trim()) ? (
                      <StatusPill tone="warning">{tNews("missingTranslationsBadge")}</StatusPill>
                    ) : null}
                  </>
                ) : null}
                <StatusPill tone="muted">{regionsSummary(post.regions)}</StatusPill>
                {post.featured ? (
                  <StatusPill tone="info">{t("featuredBadge")}</StatusPill>
                ) : null}
                <StatusPill tone={statusTone(post.status)}>
                  {post.status === "draft" || post.status === "published" || post.status === "scheduled" || post.status === "archived"
                    ? tCommon(post.status)
                    : post.status}
                </StatusPill>
                <span className="hidden text-xs text-muted-foreground sm:inline">
                  {post.publishedAt?.slice(0, 10) ?? "—"}
                </span>
                <div className="flex items-center gap-1">
                  <Link
                    href={`${base}/${post.id}`}
                    className="inline-flex rounded p-1 hover:bg-muted"
                    aria-label={t("editAria", { title: post.title.en || post.slug })}
                  >
                    <Pencil className="size-3.5" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleDelete(post.id)}
                    className="inline-flex rounded p-1 text-destructive hover:bg-muted"
                    aria-label={t("deleteAria", { title: post.title.en || post.slug })}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
          )}
        </div>
      )}
    </div>
  );
}
