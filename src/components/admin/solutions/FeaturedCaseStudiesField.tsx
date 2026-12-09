"use client";

import { useTranslations } from "next-intl";
import { useId, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CmsCaseStudy } from "@/lib/cms/repositories/case-studies-repository";
import { MAX_FEATURED_CASE_STUDIES } from "@/lib/cms/repositories/solutions-page-repository";

type StudyOption = Pick<
  CmsCaseStudy,
  "id" | "title" | "client" | "country" | "coverImage" | "status"
>;

interface Props {
  value: string[];
  onChange: (ids: string[]) => void;
  studies: StudyOption[];
  loadFailed: boolean;
  /** Defaults to MAX_FEATURED_CASE_STUDIES. */
  max?: number;
  label?: string;
  hint?: string;
}

function Row({ study, children }: { study: StudyOption; children: React.ReactNode }) {
  const t = useTranslations("admin.website.solutions");
  return (
    <div className="flex items-center gap-2 rounded-md border p-2">
      {study.coverImage ? (
        // eslint-disable-next-line @next/next/no-img-element -- CMS media URL
        <img src={study.coverImage} alt="" className="size-10 shrink-0 rounded object-cover" />
      ) : (
        <div className="size-10 shrink-0 rounded bg-muted" />
      )}
      <div className="min-w-0 flex-1 text-sm">
        <p className="truncate font-medium">{study.title.en}</p>
        <p className="truncate text-xs text-muted-foreground">
          {[study.client, study.country].filter(Boolean).join(" · ")}
          {study.status !== "published" ? ` · ${t("featuredCasesDraft")}` : ""}
        </p>
      </div>
      {children}
    </div>
  );
}

export function FeaturedCaseStudiesField({
  value,
  onChange,
  studies,
  loadFailed,
  max = MAX_FEATURED_CASE_STUDIES,
  label,
  hint,
}: Props) {
  const t = useTranslations("admin.website.solutions");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const searchId = useId();

  const byId = useMemo(() => new Map(studies.map((s) => [s.id, s])), [studies]);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return studies
      .filter((s) => s.status === "published" && !value.includes(s.id))
      .filter(
        (s) =>
          !q ||
          `${s.title.en} ${s.client} ${s.country}`.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [studies, value, query]);

  const move = (from: number, to: number) => {
    const next = [...value];
    [next[from], next[to]] = [next[to]!, next[from]!];
    onChange(next);
  };

  return (
    <div className="space-y-1.5">
      <Label htmlFor={searchId}>{label ?? t("featuredCases")}</Label>
      <p className="text-xs text-muted-foreground">
        {hint ?? t("featuredCasesHint", { max })}
      </p>
      {loadFailed ? (
        <p className="text-xs text-destructive">{t("featuredCasesLoadFailed")}</p>
      ) : null}
      {value.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("featuredCasesEmpty")}</p>
      ) : null}
      {value.map((id, i) => {
        const study = byId.get(id);
        const controls = (
          <div className="flex shrink-0">
            <Button type="button" variant="ghost" size="icon" disabled={i === 0}
              aria-label={t("featuredCasesMoveUp")} onClick={() => move(i, i - 1)}>
              <ArrowUp className="size-4" />
            </Button>
            <Button type="button" variant="ghost" size="icon" disabled={i === value.length - 1}
              aria-label={t("featuredCasesMoveDown")} onClick={() => move(i, i + 1)}>
              <ArrowDown className="size-4" />
            </Button>
            <Button type="button" variant="ghost" size="icon"
              aria-label={t("featuredCasesRemove")}
              onClick={() => onChange(value.filter((x) => x !== id))}>
              <Trash2 className="size-4" />
            </Button>
          </div>
        );
        return study ? (
          <Row key={id} study={study}>{controls}</Row>
        ) : (
          <div key={id} className="flex items-center gap-2 rounded-md border border-dashed p-2">
            <p className="flex-1 text-sm text-muted-foreground">
              {t("featuredCasesMissing", { id })}
            </p>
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
            placeholder={t("featuredCasesSearch")}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
          />
          {open ? (
            <div className="space-y-1">
              {results.length === 0 ? (
                <p className="text-xs text-muted-foreground">{t("featuredCasesNoResults")}</p>
              ) : (
                results.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className="block w-full rounded-md text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                    onClick={() => {
                      onChange([...value, s.id]);
                      setQuery("");
                      setOpen(false);
                    }}
                  >
                    <Row study={s}>{null}</Row>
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
