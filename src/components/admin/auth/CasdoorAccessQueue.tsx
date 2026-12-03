"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { toast } from "sonner";
import { StatusPill } from "@/components/admin/common";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type AccessRequest = {
  id: string;
  email: string;
  displayName: string;
  title: string | null;
  phone: string | null;
  countryCode: string | null;
  company: string | null;
  organization: string | null;
  casdoorType: string | null;
  casdoorTags: string[];
  intent: "login" | "link";
  targetExisting: boolean;
  status: "pending" | "approved" | "rejected" | "revoked";
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
};

type RoleOption = { id: string; label: string };

const HISTORY_LIMIT = 10;

/** Super Admin review of Casdoor first sign-ins and link requests. */
export function CasdoorAccessQueue({
  roles,
  onReviewed,
}: {
  roles: RoleOption[];
  onReviewed: () => void;
}) {
  const t = useTranslations("admin.casdoor.queue");
  const format = useFormatter();
  const [requests, setRequests] = useState<AccessRequest[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [roleById, setRoleById] = useState<Record<string, string>>({});
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/cms/casdoor-access", { cache: "no-store" });
      const data = (await res.json()) as { requests?: AccessRequest[]; error?: string };
      if (!res.ok) throw new Error(data.error);
      setRequests(data.requests ?? []);
    } catch {
      toast.error(t("loadFailed"));
    } finally {
      setLoaded(true);
    }
  }, [t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount; state is only set after the API responds
    void load();
  }, [load]);

  const defaultRole = roles.find((r) => r.id === "viewer")?.id ?? roles[0]?.id ?? "viewer";

  const review = async (request: AccessRequest, action: "approve" | "reject") => {
    setBusyId(request.id);
    try {
      const res = await fetch(`/api/cms/casdoor-access/${request.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          role: roleById[request.id] ?? defaultRole,
          note: noteById[request.id] ?? "",
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || t("reviewFailed"));
      toast.success(action === "approve" ? t("approved") : t("rejected"));
      await load();
      onReviewed();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("reviewFailed"));
    } finally {
      setBusyId(null);
    }
  };

  const pending = requests.filter((r) => r.status === "pending");
  const history = requests.filter((r) => r.status !== "pending").slice(0, HISTORY_LIMIT);
  // Nothing to review and no history: keep the Users page uncluttered.
  if (!loaded || (pending.length === 0 && history.length === 0)) return null;

  const date = (value: string) => format.dateTime(new Date(value), { dateStyle: "medium", timeStyle: "short" });
  const statusLabel = (status: AccessRequest["status"]) =>
    status === "approved" ? t("statusApproved") : status === "rejected" ? t("statusRejected") : t("statusRevoked");

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        {pending.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          pending.map((request) => {
            const details = [request.title, request.company, request.countryCode, request.phone, request.organization]
              .filter(Boolean)
              .join(" · ");
            return (
              <div key={request.id} className="space-y-3 rounded-xl border border-border/60 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-oboya-blue-dark">{request.displayName}</p>
                    <p className="text-sm text-muted-foreground">{request.email}</p>
                    {details && <p className="text-xs text-muted-foreground">{details}</p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    <Badge variant="outline">
                      {request.intent === "link"
                        ? t("intentLink")
                        : request.targetExisting
                          ? t("intentExisting")
                          : t("intentLogin")}
                    </Badge>
                    {request.casdoorType && <Badge variant="outline">{request.casdoorType}</Badge>}
                    {request.casdoorTags.map((tag) => (
                      <Badge key={tag} variant="outline" title={t("tags")}>
                        {tag}
                      </Badge>
                    ))}
                  </div>
                </div>
                {request.targetExisting && (
                  <p
                    className="flex items-start gap-2 rounded-lg border border-oboya-orange bg-oboya-orange/10 px-3 py-2 text-xs text-oboya-blue-dark"
                    role="note"
                  >
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-oboya-orange" aria-hidden />
                    {t("existingWarning")}
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  {t("requested")}: {date(request.createdAt)}
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="space-y-1 text-sm">
                    <span className="text-muted-foreground">{t("role")}</span>
                    <select
                      value={roleById[request.id] ?? defaultRole}
                      onChange={(e) => setRoleById((prev) => ({ ...prev, [request.id]: e.target.value }))}
                      className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
                    >
                      {roles.map((role) => (
                        <option key={role.id} value={role.id}>
                          {role.label}
                        </option>
                      ))}
                    </select>
                    <span className="block text-xs text-muted-foreground">{t("roleHint")}</span>
                  </label>
                  <label className="space-y-1 text-sm">
                    <span className="text-muted-foreground">{t("note")}</span>
                    <Input
                      value={noteById[request.id] ?? ""}
                      maxLength={500}
                      onChange={(e) => setNoteById((prev) => ({ ...prev, [request.id]: e.target.value }))}
                    />
                  </label>
                </div>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    className="rounded-full"
                    disabled={busyId !== null}
                    onClick={() => void review(request, "approve")}
                  >
                    {t("approve")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="rounded-full"
                    disabled={busyId !== null}
                    onClick={() => void review(request, "reject")}
                  >
                    {t("reject")}
                  </Button>
                </div>
              </div>
            );
          })
        )}

        {history.length > 0 && (
          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {t("history")}
            </p>
            <ul className="divide-y divide-border/60 text-sm">
              {history.map((request) => (
                <li key={request.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="min-w-0 truncate">
                    {request.displayName} <span className="text-muted-foreground">({request.email})</span>
                  </span>
                  <span className="flex items-center gap-2 text-xs text-muted-foreground">
                    {request.reviewedAt && date(request.reviewedAt)}
                    <StatusPill tone={request.status === "approved" ? "success" : "muted"}>
                      {statusLabel(request.status)}
                    </StatusPill>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
