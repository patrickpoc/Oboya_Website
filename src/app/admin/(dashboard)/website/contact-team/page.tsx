"use client";

import { showStaleDocumentToast } from "@/components/admin/stale-document-toast";
import { isStaleResponse } from "@/lib/cms/stale-document";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, ChevronDown, ChevronRight, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/layout/AdminPageHeader";
import {
  EditorGuard,
  EntityAvatar,
  ErrorState,
  FormSkeleton,
  MasterDetailLayout,
} from "@/components/admin/common";
import { ImageField } from "@/components/admin/media/ImageField";
import { Can } from "@/components/admin/permissions/Can";
import { AccessDenied } from "@/components/admin/permissions/AccessDenied";
import { usePendingApprovalNotice } from "@/components/admin/approvals/use-pending-approval-notice";
import { PendingChangeBanner } from "@/components/admin/approvals/PendingChangeBanner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CountryFlagPicker } from "@/components/admin/CountryFlagPicker";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { normalizeContactTeam, type ContactPerson } from "@/lib/cms/repositories/contact-team-repository";
import type { ContactPageFilter } from "@/lib/cms/repositories/contact-page-repository";

const ALL = "__all__";

const warningsOf = (p: ContactPerson) => [
  ...(p.photo ? [] : (["warnNoPhoto"] as const)),
  ...(p.email ? [] : (["warnNoEmail"] as const)),
];

export default function ContactTeamAdmin() {
  const t = useTranslations("admin.website.contactTeam");
  const tCommon = useTranslations("admin.common");
  const [people, setPeople] = useState<ContactPerson[] | null>(null);
  const [saved, setSaved] = useState<ContactPerson[] | null>(null);
  const version = useRef<string | null>(null);
  const [filters, setFilters] = useState<ContactPageFilter[]>([]);
  const [selected, setSelected] = useState<string>(ALL);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [toDelete, setToDelete] = useState<ContactPerson | null>(null);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const notifyPending = usePendingApprovalNotice();

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const [teamRes, pageRes] = await Promise.all([
        fetch("/api/cms/contact-team?forEdit=1", { cache: "no-store" }),
        fetch("/api/cms/contact-page?forEdit=1", { cache: "no-store" }),
      ]);
      if (!teamRes.ok || !pageRes.ok) throw new Error(tCommon("loadFailed"));
      version.current = teamRes.headers.get("x-document-version");
      const team = normalizeContactTeam(await teamRes.json());
      setPeople(team);
      setSaved(team);
      setFilters(((await pageRes.json()) as { filters: ContactPageFilter[] }).filters);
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

  const dirty = useMemo(
    () => people !== null && saved !== null && JSON.stringify(normalizeContactTeam(people)) !== JSON.stringify(saved),
    [people, saved]
  );

  /** Configured filters plus any region still used by people but missing from the filters. */
  const entries = useMemo(() => {
    const known = new Set(filters.map((f) => f.id));
    const orphans = [...new Set((people ?? []).map((p) => p.region))].filter((r) => !known.has(r));
    return [
      ...filters.map((f) => ({ id: f.id, label: f.label.en || f.id, enabled: f.enabled, unknown: false })),
      ...orphans.map((id) => ({ id, label: id, enabled: true, unknown: true })),
    ];
  }, [filters, people]);

  const update = (id: string, patch: Partial<ContactPerson>) =>
    setPeople((prev) => prev && prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));

  const add = (region: string) => {
    const id = `person-${Date.now().toString(36)}`;
    setPeople((prev) => [
      ...(prev ?? []),
      {
        id,
        name: t("newPerson"),
        email: "",
        phone: "",
        countryCode: "",
        region,
        enabled: true,
        sortOrder: (prev ?? []).filter((p) => p.region === region).length,
      },
    ]);
    setOpen((prev) => new Set(prev).add(id));
  };

  /** Moves a person to another filter (appended last) and renumbers the old one. */
  const changeRegion = (id: string, region: string) =>
    setPeople((prev) => {
      if (!prev) return prev;
      const moved = prev.map((p) =>
        p.id === id ? { ...p, region, sortOrder: prev.filter((q) => q.region === region).length } : p
      );
      return renumber(moved);
    });

  const renumber = (list: ContactPerson[]) => {
    const counters = new Map<string, number>();
    return [...list]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((p) => {
        const n = counters.get(p.region) ?? 0;
        counters.set(p.region, n + 1);
        return p.sortOrder === n ? p : { ...p, sortOrder: n };
      });
  };

  /** Swap with the neighbour in the same region and renumber that region. */
  const move = (region: string, index: number, dir: -1 | 1) =>
    setPeople((prev) => {
      if (!prev) return prev;
      const group = prev.filter((p) => p.region === region).sort((a, b) => a.sortOrder - b.sortOrder);
      const target = index + dir;
      if (target < 0 || target >= group.length) return prev;
      [group[index], group[target]] = [group[target], group[index]];
      const order = new Map(group.map((p, i) => [p.id, i]));
      return prev.map((p) => (order.has(p.id) ? { ...p, sortOrder: order.get(p.id)! } : p));
    });

  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const handleSave = async () => {
    if (!people || saving || !dirty) return;
    if (people.some((p) => !p.name.trim())) {
      toast.error(t("invalid"));
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/cms/contact-team", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...(version.current ? { "x-base-version": version.current } : {}),
        },
        body: JSON.stringify(people),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => null)) as { error?: string } | null;
        if (isStaleResponse(res, err)) {
          showStaleDocumentToast(tCommon("staleDocument"), tCommon("reload"));
          return;
        }
        throw new Error(res.status === 400 && err?.error ? err.error : t("saveFailed"));
      }
      const body = await res.json().catch(() => null);
      version.current = res.headers.get("x-document-version") ?? version.current;
      if (!notifyPending(body)) {
        if (Array.isArray(body)) {
          const next = normalizeContactTeam(body);
          setPeople(next);
          setSaved(next);
        }
        toast.success(t("saved"));
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <FormSkeleton />;
  if (loadFailed || !people) {
    return <ErrorState message={tCommon("editorLoadFailed")} onRetry={() => void load()} />;
  }

  const q = query.trim().toLowerCase();
  const visibleEntries = entries.filter((e) => !q || e.label.toLowerCase().includes(q));
  const countOf = (id: string) => people.filter((p) => p.region === id).length;
  const warnOf = (id: string) =>
    people.filter((p) => (id === ALL || p.region === id) && warningsOf(p).length > 0).length;
  const current = entries.find((e) => e.id === selected);
  const shown = people
    .filter((p) => selected === ALL || p.region === selected)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const labelOf = (id: string) => entries.find((e) => e.id === id)?.label ?? t("unknownRegion");

  const rowClass = (active: boolean) =>
    cn(
      "flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors",
      active ? "bg-oboya-blue text-white" : "hover:bg-oboya-soft-white"
    );

  const list = (
    <div className="space-y-3 p-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">{t("filtersTitle")}</p>
        <Link href="/admin/website/contact-page" className="text-xs text-oboya-blue underline">
          {t("manageFilters")}
        </Link>
      </div>
      <Input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t("searchFilters")}
        aria-label={t("searchFilters")}
      />
      <ul className="space-y-1">
        <li>
          <button type="button" className={rowClass(selected === ALL)} aria-current={selected === ALL ? "true" : undefined} onClick={() => setSelected(ALL)}>
            <span className="font-medium">{t("allPeople")}</span>
            <span className="flex items-center gap-1.5 text-xs">
              {warnOf(ALL) > 0 ? <AlertTriangle role="img" className="size-3.5 text-oboya-orange" aria-label={t("warnCount", { count: warnOf(ALL) })} /> : null}
              {people.length}
            </span>
          </button>
        </li>
        {visibleEntries.map((e) => (
          <li key={e.id}>
            <button type="button" className={rowClass(selected === e.id)} aria-current={selected === e.id ? "true" : undefined} onClick={() => setSelected(e.id)}>
              <span className="min-w-0 truncate">{e.label}</span>
              <span className="flex shrink-0 items-center gap-1.5 text-xs">
                {e.unknown ? <Badge variant="destructive">{t("unknownRegion")}</Badge> : null}
                {!e.enabled ? <Badge variant="outline">{t("tabHidden")}</Badge> : null}
                {warnOf(e.id) > 0 ? <AlertTriangle role="img" className="size-3.5 text-oboya-orange" aria-label={t("warnCount", { count: warnOf(e.id) })} /> : null}
                {countOf(e.id)}
              </span>
            </button>
          </li>
        ))}
        {visibleEntries.length === 0 ? <li className="px-3 py-2 text-xs text-muted-foreground">{t("noFilters")}</li> : null}
      </ul>
    </div>
  );

  const detail = (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">{selected === ALL ? t("allPeople") : (current?.label ?? "")}</h2>
          <p className="text-xs text-muted-foreground">{t("peopleCount", { count: shown.length })}</p>
        </div>
        {selected !== ALL ? (
          <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={() => add(selected)}>
            <Plus className="size-4" /> {t("addPerson")}
          </Button>
        ) : null}
      </div>
      {shown.length === 0 ? <p className="text-sm text-muted-foreground">{t("emptyRegion")}</p> : null}
      {shown.map((person) => {
        const index = people.filter((p) => p.region === person.region).sort((a, b) => a.sortOrder - b.sortOrder).findIndex((p) => p.id === person.id);
        const groupSize = countOf(person.region);
        const isOpen = open.has(person.id);
        const warns = warningsOf(person);
        return (
          <div key={person.id} className="rounded-lg border">
            <div className="flex items-center gap-2 p-2">
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-3 text-left"
                aria-expanded={isOpen}
                onClick={() => toggle(person.id)}
              >
                {isOpen ? <ChevronDown className="size-4 shrink-0" /> : <ChevronRight className="size-4 shrink-0" />}
                {person.photo ? (
                  // eslint-disable-next-line @next/next/no-img-element -- admin thumbnail of an arbitrary CMS image URL
                  <img src={person.photo} alt="" className="size-9 shrink-0 rounded-full object-cover" />
                ) : (
                  <EntityAvatar name={person.name} />
                )}
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{person.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {[person.email, person.phone].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </button>
              {selected === ALL ? <Badge variant="outline">{labelOf(person.region)}</Badge> : null}
              {!person.enabled ? <Badge variant="outline">{t("disabledBadge")}</Badge> : null}
              {warns.map((w) => (
                <Badge key={w} variant="outline" className="text-oboya-orange">
                  {t(w)}
                </Badge>
              ))}
              <Button type="button" variant="ghost" size="icon" aria-label={t("moveUp")} disabled={index === 0} onClick={() => move(person.region, index, -1)}>
                <ArrowUp className="size-4" />
              </Button>
              <Button type="button" variant="ghost" size="icon" aria-label={t("moveDown")} disabled={index === groupSize - 1} onClick={() => move(person.region, index, 1)}>
                <ArrowDown className="size-4" />
              </Button>
              <Button type="button" variant="ghost" size="icon" aria-label={t("delete")} onClick={() => setToDelete(person)}>
                <Trash2 className="size-4 text-destructive" />
              </Button>
            </div>
            {isOpen ? (
              <div className="space-y-3 border-t p-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor={`name-${person.id}`}>{t("name")}</Label>
                    <Input id={`name-${person.id}`} value={person.name} onChange={(e) => update(person.id, { name: e.target.value })} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={`email-${person.id}`}>{t("email")}</Label>
                    <Input id={`email-${person.id}`} type="email" value={person.email} onChange={(e) => update(person.id, { email: e.target.value })} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={`phone-${person.id}`}>{t("phone")}</Label>
                    <Input id={`phone-${person.id}`} value={person.phone} onChange={(e) => update(person.id, { phone: e.target.value })} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={`country-${person.id}`}>{t("country")}</Label>
                    <CountryFlagPicker id={`country-${person.id}`} value={person.countryCode} onChange={(code) => update(person.id, { countryCode: code })} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={`region-${person.id}`}>{t("moveToRegion")}</Label>
                    <Select value={person.region} onValueChange={(next) => next && changeRegion(person.id, next)}>
                      <SelectTrigger id={`region-${person.id}`} className="h-9 w-full">
                        <SelectValue>{labelOf(person.region)}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {entries.map((e) => (
                          <SelectItem key={e.id} value={e.id}>
                            {e.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <ImageField label={t("photo")} value={person.photo ?? ""} optional onChange={(url) => update(person.id, { photo: url || undefined })} />
                <label className="flex items-center gap-2 text-sm font-medium">
                  <Switch checked={person.enabled} onCheckedChange={(on) => update(person.id, { enabled: on })} />
                  {t("enabled")}
                </label>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );

  return (
    <Can module="website" action="edit" fallback={<AccessDenied />}>
      <div>
        <AdminPageHeader title={t("title")} description={t("description")} />
        <PendingChangeBanner entityType="contact_team" entityId="contact-team" />

        <MasterDetailLayout list={list} detail={detail} listWidth="300px" />

        <Button
          onClick={() => void handleSave()}
          disabled={saving || !dirty}
          className="mt-6 w-fit rounded-full bg-oboya-green"
        >
          {saving ? tCommon("saving") : t("save")}
        </Button>
        <EditorGuard
          dirty={dirty}
          saving={saving}
          onSave={() => void handleSave()}
          onDiscard={() => setDiscardOpen(true)}
          saveLabel={t("save")}
        />

        <Dialog open={toDelete !== null} onOpenChange={(o) => !o && setToDelete(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("deleteTitle")}</DialogTitle>
              <DialogDescription>{t("deleteBody", { name: toDelete?.name ?? "" })}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setToDelete(null)}>
                {t("cancel")}
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() => {
                  if (toDelete) setPeople((prev) => prev && renumber(prev.filter((p) => p.id !== toDelete.id)));
                  setToDelete(null);
                }}
              >
                {t("delete")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={discardOpen} onOpenChange={setDiscardOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("discardTitle")}</DialogTitle>
              <DialogDescription>{t("discardBody")}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDiscardOpen(false)}>
                {t("cancel")}
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() => {
                  setPeople(saved);
                  setDiscardOpen(false);
                }}
              >
                {tCommon("discard")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </Can>
  );
}
