"use client";

import { Fragment, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/layout/AdminPageHeader";
import { EntityAvatar, FilterBar, FilterSelect, SearchInput, StatusPill } from "@/components/admin/common";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { WEBSITE_AUDIT_MODULES } from "@/lib/cms/audit/changes";
import type { AuditLogEntry } from "@/lib/cms/types";

const PAGE_SIZE = 25;
const MODULES = [...WEBSITE_AUDIT_MODULES];

type PageData = {
  items: AuditLogEntry[];
  total: number;
  users: { id: string; name: string; email?: string }[];
};

/** Admin screen for a logged entity, when one exists. */
function adminHref(e: AuditLogEntry): string | null {
  const id = e.resourceId ? encodeURIComponent(e.resourceId) : "";
  switch (e.entityType) {
    case "blog_post":
      return id ? `/admin/blog/posts/${id}` : "/admin/blog";
    case "case_study":
      return id ? `/admin/case-studies/${id}` : "/admin/case-studies";
    case "map_locations":
      return "/admin/global-presence";
    case "media_asset":
    case "media_folder":
      return "/admin/media";
    default:
      return null;
  }
}

function fmt(v: unknown) {
  return v === undefined ? "—" : v === null ? "null" : String(v);
}

export default function AuditLogsPage() {
  const t = useTranslations("admin.audit");
  const tCommon = useTranslations("admin.common");
  const [f, setF] = useState({ userId: "", module: "", action: "", from: "", to: "", q: "" });
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PageData>({ items: [], total: 0, users: [] });
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<string | null>(null);

  // Debounce the free-text search.
  useEffect(() => {
    const id = setTimeout(() => {
      setF((p) => (p.q === q ? p : { ...p, q }));
      setPage(1);
    }, 300);
    return () => clearTimeout(id);
  }, [q]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const sp = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
        for (const [k, v] of Object.entries(f)) if (v) sp.set(k, v);
        const res = await fetch(`/api/cms/audit-logs?${sp}`);
        if (!res.ok) throw new Error("load");
        const json = (await res.json()) as PageData;
        if (!cancelled) setData(json);
      } catch {
        if (!cancelled) toast.error(t("loadFailed"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [f, page, t]);

  const set = (patch: Partial<typeof f>) => {
    setLoading(true);
    setF((p) => ({ ...p, ...patch }));
    setPage(1);
  };
  const label = (group: "modules" | "actions", key: string) => {
    const k = key.replace(/\./g, "_");
    return t.has(`${group}.${k}`) ? t(`${group}.${k}`) : key;
  };
  const pages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
  const actionOptions = ["create", "update", "delete", "approval.submitted", "approval.approved", "approval.rejected"].map(
    (value) => ({ value, label: label("actions", value) })
  );

  return (
    <div>
      <AdminPageHeader title={t("title")} description={t("description")} />
      <FilterBar
        className="mb-4"
        showReset={Boolean(f.userId || f.module || f.action || f.from || f.to || q)}
        onReset={() => {
          setQ("");
          set({ userId: "", module: "", action: "", from: "", to: "", q: "" });
        }}
      >
        <SearchInput value={q} onChange={setQ} placeholder={t("searchPlaceholder")} />
        <FilterSelect
          label={tCommon("user")}
          allLabel={t("allUsers")}
          value={f.userId}
          onChange={(userId) => set({ userId })}
          options={data.users.map((u) => ({ value: u.id, label: u.name || u.email || u.id }))}
        />
        <FilterSelect
          label={tCommon("module")}
          allLabel={t("allModules")}
          value={f.module}
          onChange={(module) => set({ module })}
          options={MODULES.map((value) => ({ value, label: label("modules", value) }))}
        />
        <FilterSelect
          label={tCommon("action")}
          allLabel={t("allActions")}
          value={f.action}
          onChange={(action) => set({ action })}
          options={actionOptions}
        />
        {(["from", "to"] as const).map((k) => (
          <label key={k} className="flex items-center gap-1.5 text-xs text-muted-foreground">
            {t(k)}
            <input
              type="date"
              value={f[k]}
              onChange={(e) => set({ [k]: e.target.value })}
              className="h-8 rounded-md border border-border/70 bg-white px-2 text-xs"
            />
          </label>
        ))}
      </FilterBar>

      <div className="rounded-xl border border-border/70 bg-white">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8" />
              <TableHead>{t("when")}</TableHead>
              <TableHead>{t("who")}</TableHead>
              <TableHead>{t("where")}</TableHead>
              <TableHead>{tCommon("action")}</TableHead>
              <TableHead>{t("what")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.items.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                  {loading ? tCommon("loading") : tCommon("noResults")}
                </TableCell>
              </TableRow>
            ) : (
              data.items.map((e) => {
                const href = adminHref(e);
                const expanded = open === e.id;
                const items = e.changes?.items ?? [];
                return (
                  <Fragment key={e.id}>
                    <TableRow className="align-top">
                      <TableCell>
                        {items.length > 0 ? (
                          <button
                            type="button"
                            aria-label={expanded ? t("collapse") : t("expand")}
                            aria-expanded={expanded}
                            onClick={() => setOpen(expanded ? null : e.id)}
                          >
                            {expanded ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                          </button>
                        ) : null}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{new Date(e.createdAt).toLocaleString()}</TableCell>
                      <TableCell>
                        <span className="inline-flex items-center gap-2">
                          <EntityAvatar name={e.userName} size="sm" />
                          <span className="flex flex-col leading-tight">
                            <span>{e.userName || t("unknownUser")}</span>
                            {e.userEmail ? <span className="text-xs text-muted-foreground">{e.userEmail}</span> : null}
                          </span>
                        </span>
                      </TableCell>
                      <TableCell>
                        <span className="text-xs text-muted-foreground">{label("modules", e.module)} ›</span>{" "}
                        {href ? (
                          <a href={href} className="text-oboya-blue hover:underline">
                            {e.entityLabel || e.resourceId || t("open")}
                          </a>
                        ) : (
                          <span>{e.entityLabel || e.resourceId || "—"}</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <StatusPill tone="brand">{label("actions", e.action)}</StatusPill>
                      </TableCell>
                      <TableCell className="max-w-md whitespace-normal break-words text-xs">
                        {e.details ?? t("noChanges")}
                      </TableCell>
                    </TableRow>
                    {expanded ? (
                      <TableRow>
                        <TableCell />
                        <TableCell colSpan={5}>
                          <dl className="grid grid-cols-[minmax(8rem,16rem)_1fr_1fr] gap-x-4 gap-y-1 text-xs">
                            <dt className="font-medium">{t("what")}</dt>
                            <dd className="font-medium">{t("before")}</dd>
                            <dd className="font-medium">{t("after")}</dd>
                            {items.map((c, i) => (
                              <Fragment key={`${c.path}-${i}`}>
                                <dt className="break-all font-mono">{c.path}</dt>
                                {c.note ? (
                                  <dd className="col-span-2">{c.note}</dd>
                                ) : (
                                  <>
                                    <dd className="break-words text-oboya-orange">{fmt(c.before)}</dd>
                                    <dd className="break-words text-oboya-green">{fmt(c.after)}</dd>
                                  </>
                                )}
                              </Fragment>
                            ))}
                          </dl>
                          {(e.changes?.total ?? 0) > items.length ? (
                            <p className="mt-2 text-xs text-muted-foreground">
                              {t("moreChanges", { count: (e.changes?.total ?? 0) - items.length })}
                            </p>
                          ) : null}
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </Fragment>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
        <span>
          {data.total > 0
            ? tCommon("showing", {
                from: (page - 1) * PAGE_SIZE + 1,
                to: Math.min(page * PAGE_SIZE, data.total),
                total: data.total,
              })
            : null}
        </span>
        <span className="flex items-center gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => { setLoading(true); setPage(page - 1); }}>
            {tCommon("prev")}
          </Button>
          <span>
            {page} / {pages}
          </span>
          <Button variant="outline" size="sm" disabled={page >= pages || loading} onClick={() => { setLoading(true); setPage(page + 1); }}>
            {tCommon("next")}
          </Button>
        </span>
      </div>
    </div>
  );
}
