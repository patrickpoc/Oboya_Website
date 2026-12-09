"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FeaturedCaseStudiesField } from "@/components/admin/solutions/FeaturedCaseStudiesField";
import type { CmsBlogPost } from "@/lib/cms/repositories/blog-repository";
import type { CmsCaseStudy } from "@/lib/cms/repositories/case-studies-repository";

type PostOption = Pick<CmsBlogPost, "id" | "title" | "categoryId" | "featuredImage" | "status" | "publishedAt">;

interface Sources {
  studies: CmsCaseStudy[];
  posts: PostOption[];
  studiesFailed: boolean;
  postsFailed: boolean;
}

let sourcesPromise: Promise<Sources> | null = null;

/** Case studies + blog/news posts for the pickers; fetched once per admin session. */
function loadSources(): Promise<Sources> {
  if (!sourcesPromise) {
    const get = async <T,>(url: string): Promise<T[] | null> => {
      try {
        const res = await fetch(url, { cache: "no-store" });
        return res.ok ? ((await res.json()) as T[]) : null;
      } catch {
        return null;
      }
    };
    sourcesPromise = Promise.all([
      get<CmsCaseStudy>("/api/cms/case-studies?fields=list"),
      get<PostOption>("/api/cms/blog-posts?fields=list"),
    ]).then(([studies, posts]) => {
      if (!studies || !posts) sourcesPromise = null; // retry on next mount
      return {
        studies: studies ?? [],
        posts: Array.isArray(posts) ? posts : [],
        studiesFailed: !studies,
        postsFailed: !posts,
      };
    });
  }
  return sourcesPromise;
}

function PostRow({ post, children }: { post: PostOption; children: React.ReactNode }) {
  const t = useTranslations("admin.website.solutions.related");
  return (
    <div className="flex items-center gap-2 rounded-md border p-2">
      {post.featuredImage ? (
        // eslint-disable-next-line @next/next/no-img-element -- CMS media URL
        <img src={post.featuredImage} alt="" className="size-10 shrink-0 rounded object-cover" />
      ) : (
        <div className="size-10 shrink-0 rounded bg-muted" />
      )}
      <div className="min-w-0 flex-1 text-sm">
        <p className="truncate font-medium">{post.title.en}</p>
        <p className="truncate text-xs text-muted-foreground">
          {[post.categoryId, post.publishedAt?.slice(0, 10)].filter(Boolean).join(" · ")}
          {post.status !== "published" ? ` · ${t("draft")}` : ""}
        </p>
      </div>
      {children}
    </div>
  );
}

function InsightsField({
  value,
  onChange,
  posts,
  loadFailed,
  max,
  hint,
}: {
  value: string[];
  onChange: (ids: string[]) => void;
  posts: PostOption[];
  loadFailed: boolean;
  max: number;
  hint: string;
}) {
  const t = useTranslations("admin.website.solutions.related");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const searchId = useId();
  const byId = useMemo(() => new Map(posts.map((p) => [p.id, p])), [posts]);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return posts
      .filter((p) => p.status === "published" && !value.includes(p.id))
      .filter((p) => !q || `${p.title.en} ${p.categoryId}`.toLowerCase().includes(q))
      .sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""))
      .slice(0, 8);
  }, [posts, value, query]);
  const move = (from: number, to: number) => {
    const next = [...value];
    [next[from], next[to]] = [next[to]!, next[from]!];
    onChange(next);
  };

  return (
    <div className="space-y-1.5">
      <Label htmlFor={searchId}>{t("insights")}</Label>
      <p className="text-xs text-muted-foreground">{hint}</p>
      {loadFailed ? <p className="text-xs text-destructive">{t("insightsLoadFailed")}</p> : null}
      {value.length === 0 ? <p className="text-sm text-muted-foreground">{t("insightsEmpty")}</p> : null}
      {value.map((id, i) => {
        const post = byId.get(id);
        const controls = (
          <div className="flex shrink-0">
            <Button type="button" variant="ghost" size="icon" disabled={i === 0}
              aria-label={t("moveUp")} onClick={() => move(i, i - 1)}>
              <ArrowUp className="size-4" />
            </Button>
            <Button type="button" variant="ghost" size="icon" disabled={i === value.length - 1}
              aria-label={t("moveDown")} onClick={() => move(i, i + 1)}>
              <ArrowDown className="size-4" />
            </Button>
            <Button type="button" variant="ghost" size="icon" aria-label={t("remove")}
              onClick={() => onChange(value.filter((x) => x !== id))}>
              <Trash2 className="size-4" />
            </Button>
          </div>
        );
        return post ? (
          <PostRow key={id} post={post}>{controls}</PostRow>
        ) : (
          <div key={id} className="flex items-center gap-2 rounded-md border border-dashed p-2">
            <p className="flex-1 text-sm text-muted-foreground">{t("missing", { id })}</p>
            {controls}
          </div>
        );
      })}
      {value.length < max ? (
        <div className="space-y-1">
          <Input
            id={searchId}
            type="search"
            value={query}
            placeholder={t("insightsSearch")}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
          />
          {open ? (
            <div className="space-y-1">
              {results.length === 0 ? (
                <p className="text-xs text-muted-foreground">{t("noResults")}</p>
              ) : (
                results.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="block w-full rounded-md text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                    onClick={() => {
                      onChange([...value, p.id]);
                      setQuery("");
                      setOpen(false);
                    }}
                  >
                    <PostRow post={p}>{null}</PostRow>
                  </button>
                ))
              )}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function useSources(): Sources | null {
  const [sources, setSources] = useState<Sources | null>(null);
  useEffect(() => {
    let alive = true;
    void loadSources().then((s) => alive && setSources(s));
    return () => {
      alive = false;
    };
  }, []);
  return sources;
}

/** Blog/news picker that loads its own post list. */
export function FeaturedInsightsField({
  value,
  onChange,
  max,
  hint,
}: {
  value: string[];
  onChange: (ids: string[]) => void;
  max: number;
  hint: string;
}) {
  const sources = useSources();
  return (
    <InsightsField
      value={value}
      onChange={onChange}
      posts={sources?.posts ?? []}
      loadFailed={sources?.postsFailed ?? false}
      max={max}
      hint={hint}
    />
  );
}

/** Manual case study + blog/news picks for a "Featured Case Studies & Related Insights" grid. */
export function RelatedContentPicker({
  caseStudyIds,
  insightIds,
  onChange,
  max,
  caseStudiesHint,
  insightsHint,
}: {
  caseStudyIds: string[];
  insightIds: string[];
  onChange: (next: { caseStudyIds: string[]; insightIds: string[] }) => void;
  max: number;
  caseStudiesHint: string;
  insightsHint: string;
}) {
  const t = useTranslations("admin.website.solutions.related");
  const sources = useSources();

  return (
    <div className="space-y-5">
      <FeaturedCaseStudiesField
        value={caseStudyIds}
        onChange={(ids) => onChange({ caseStudyIds: ids, insightIds })}
        studies={sources?.studies ?? []}
        loadFailed={sources?.studiesFailed ?? false}
        max={max}
        label={t("caseStudies")}
        hint={caseStudiesHint}
      />
      <InsightsField
        value={insightIds}
        onChange={(ids) => onChange({ caseStudyIds, insightIds: ids })}
        posts={sources?.posts ?? []}
        loadFailed={sources?.postsFailed ?? false}
        max={max}
        hint={insightsHint}
      />
    </div>
  );
}
