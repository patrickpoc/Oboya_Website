"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { CmsUser } from "@/lib/cms/types";

type CasdoorLink = {
  linked: boolean;
  email: string | null;
  displayName: string | null;
  title: string | null;
  phone: string | null;
  countryCode: string | null;
  company: string | null;
  organization: string | null;
  linkedAt: string | null;
  canUnlink: boolean;
  request: { status: "pending" | "approved" | "rejected" | "revoked" } | null;
};

const CALLBACK_ERRORS = new Set([
  "casdoor_unavailable",
  "casdoor_denied",
  "casdoor_oauth_state",
  "casdoor_oauth_session",
  "casdoor_oauth_token",
  "casdoor_oauth_profile",
  "casdoor_rejected",
  "casdoor_conflict",
  "casdoor_already_linked",
  "casdoor_domain_not_allowed",
  "casdoor_account_type_not_allowed",
  "casdoor_organization_not_allowed",
  "casdoor_failed",
]);

/** Casdoor link state, imported account fields and sync/unlink actions. */
export function CasdoorLinkCard({ onSynced }: { onSynced: (user: CmsUser) => void }) {
  const t = useTranslations("admin.casdoor");
  const format = useFormatter();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [configured, setConfigured] = useState(false);
  const [link, setLink] = useState<CasdoorLink | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/cms/me/casdoor", { cache: "no-store" });
      const data = (await res.json()) as {
        configured?: boolean;
        link?: CasdoorLink | null;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || t("profile.loadFailed"));
      setConfigured(Boolean(data.configured));
      setLink(data.link ?? null);
    } catch {
      toast.error(t("profile.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount; the loader sets loading state before awaiting the API
    void load();
  }, [load]);

  // Results of the Casdoor link round-trip arrive as query parameters once.
  useEffect(() => {
    const result = searchParams.get("casdoor");
    const error = searchParams.get("error");
    if (!result && !error) return;
    if (result === "linked") toast.success(t("profile.linkedToast"));
    else if (result === "pending") toast.message(t("profile.pendingToast"));
    if (error && CALLBACK_ERRORS.has(error)) toast.error(t(`errors.${error}`));
    router.replace(pathname);
  }, [searchParams, router, pathname, t]);

  const refreshUser = async () => {
    const res = await fetch("/api/cms/me", { cache: "no-store" });
    const data = (await res.json()) as { user?: CmsUser };
    if (res.ok && data.user) onSynced(data.user);
  };

  const handleSync = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/cms/me/casdoor", { method: "POST" });
      if (!res.ok) throw new Error();
      await refreshUser();
      toast.success(t("profile.synced"));
    } catch {
      toast.error(t("profile.syncFailed"));
    } finally {
      setBusy(false);
    }
  };

  const handleUnlink = async () => {
    if (!confirm(t("profile.unlinkConfirm"))) return;
    setBusy(true);
    try {
      const res = await fetch("/api/cms/me/casdoor", { method: "DELETE" });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error === "no_password" ? t("profile.noPassword") : t("profile.unlinkFailed"));
      }
      toast.success(t("profile.unlinked"));
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("profile.unlinkFailed"));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return null;

  const imported: Array<[string, string | null]> = link?.linked
    ? [
        [t("profile.displayName"), link.displayName],
        [t("profile.jobTitle"), link.title],
        [t("profile.phone"), link.phone],
        [t("profile.country"), link.countryCode],
        [t("profile.company"), link.company],
        [t("profile.organization"), link.organization],
      ]
    : [];
  const requestStatus = link?.request?.status;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("profile.title")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("profile.description")}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        {!configured && !link?.linked ? (
          <p className="text-sm text-muted-foreground">{t("profile.notConfigured")}</p>
        ) : link?.linked ? (
          <>
            <div>
              <p className="font-medium text-oboya-blue-dark">
                {t("profile.linkedAs", { email: link.email ?? "" })}
              </p>
              {link.linkedAt && (
                <p className="text-xs text-muted-foreground">
                  {t("profile.linkedAt", {
                    date: format.dateTime(new Date(link.linkedAt), { dateStyle: "medium" }),
                  })}
                </p>
              )}
            </div>
            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {t("profile.imported")}
              </p>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                {imported.map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="text-oboya-blue-dark">{value || "—"}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                className="rounded-full"
                disabled={busy}
                onClick={() => void handleSync()}
              >
                {busy ? t("profile.syncing") : t("profile.sync")}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="rounded-full"
                disabled={busy || !link.canUnlink}
                title={link.canUnlink ? undefined : t("profile.noPassword")}
                onClick={() => void handleUnlink()}
              >
                {t("profile.unlink")}
              </Button>
            </div>
            {!link.canUnlink && (
              <p className="text-xs text-muted-foreground">{t("profile.noPassword")}</p>
            )}
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              {requestStatus === "pending"
                ? t("profile.pending")
                : requestStatus === "rejected"
                  ? t("profile.rejected")
                  : requestStatus === "revoked"
                    ? t("profile.revoked")
                    : t("profile.notLinked")}
            </p>
            {requestStatus !== "pending" && (
              // A full-page GET to the OAuth start route (not a client navigation).
              <form action="/api/auth/casdoor/login" method="get">
                <input type="hidden" name="intent" value="link" />
                <Button type="submit" className="rounded-full">
                  {t("profile.link")}
                </Button>
              </form>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
