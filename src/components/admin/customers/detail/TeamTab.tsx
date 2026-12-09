"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Mail, RotateCw, Trash2, UserX } from "lucide-react";
import { toast } from "sonner";
import { EmptyState, EntityAvatar, ErrorState, ListSkeleton, StatusPill } from "@/components/admin/common";
import { useAdmin } from "@/contexts/AdminContext";
import type { CompanyMemberRole } from "@/lib/account/types";
import type { AdminCustomerInvite, AdminCustomerMember } from "@/lib/cms/customers/types";
import { MemberRolePill, apiJson, cardClass, selectClass, useCustomerSection, useFormatters } from "../shared";

const ROLES: CompanyMemberRole[] = ["owner", "admin", "buyer", "viewer"];

export function TeamTab({ companyId }: { companyId: string }) {
  const t = useTranslations("admin.customers.detail.team");
  const tCommon = useTranslations("admin.common");
  const { can } = useAdmin();
  const canEdit = can("customers", "edit");
  const { relative, date } = useFormatters();
  const section = useCustomerSection<{ members: AdminCustomerMember[]; invites: AdminCustomerInvite[] }>(`/api/cms/customers/${companyId}/members`);

  const patch = async (body: Record<string, unknown>) => {
    try {
      const data = await apiJson<{ members: AdminCustomerMember[]; invites: AdminCustomerInvite[] }>(`/api/cms/customers/${companyId}/members`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      section.setData(data);
      toast.success(t("updated"));
    } catch (err) {
      const message = err instanceof Error ? err.message : t("updateFailed");
      toast.error(/last owner/i.test(message) ? t("lastOwner") : message);
    }
  };

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<CompanyMemberRole>("buyer");
  const [sending, setSending] = useState(false);

  const sendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      const data = await apiJson<{ members: AdminCustomerMember[]; invites: AdminCustomerInvite[]; emailQueued: boolean }>(
        `/api/cms/customers/${companyId}/invites`,
        { method: "POST", body: JSON.stringify({ email: inviteEmail, role: inviteRole }) }
      );
      section.setData({ members: data.members, invites: data.invites });
      setInviteEmail("");
      if (data.emailQueued) toast.success(t("invited"));
      else toast.warning(t("inviteQueueFailed"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("inviteFailed"));
    } finally {
      setSending(false);
    }
  };

  const resend = async (invite: AdminCustomerInvite) => {
    try {
      const data = await apiJson<{ members: AdminCustomerMember[]; invites: AdminCustomerInvite[]; emailQueued: boolean }>(
        `/api/cms/customers/${companyId}/invites/${invite.id}`,
        { method: "PATCH" }
      );
      section.setData({ members: data.members, invites: data.invites });
      if (data.emailQueued) toast.success(t("resent"));
      else toast.warning(t("inviteQueueFailed"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("inviteFailed"));
    }
  };

  const revoke = async (invite: AdminCustomerInvite) => {
    try {
      await apiJson(`/api/cms/customers/${companyId}/invites/${invite.id}`, { method: "DELETE" });
      section.setData((prev) => (prev ? { ...prev, invites: prev.invites.filter((i) => i.id !== invite.id) } : prev));
      toast.success(t("revoked"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tCommon("deleteFailed"));
    }
  };

  if (section.loading) return <ListSkeleton rows={3} />;
  if (section.error || !section.data) return <ErrorState message={section.error ?? undefined} onRetry={section.reload} />;
  const { members, invites } = section.data;
  const active = members.filter((m) => m.status === "active");
  const removed = members.filter((m) => m.status !== "active");

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <section className={`${cardClass} p-5 lg:col-span-2`}>
        <h2 className="mb-4 text-sm font-semibold text-oboya-blue-dark">{t("title")}</h2>
        {active.length === 0 ? (
          <EmptyState title={t("empty")} />
        ) : (
          <ul className="divide-y divide-border/60">
            {[...active, ...removed].map((member) => {
              const name = member.fullName || member.emailMasked || member.userId.slice(0, 8);
              const inactive = member.status !== "active" || member.profileStatus !== "active";
              return (
                <li key={member.userId} className="flex flex-wrap items-center gap-3 py-3">
                  <EntityAvatar name={name} size="md" dimmed={inactive} />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-oboya-blue-dark">
                      <span className="truncate">{name}</span>
                      <MemberRolePill role={member.role} />
                      {member.status !== "active" ? <StatusPill tone="muted" size="xs">{t("removed")}</StatusPill> : null}
                      {member.profileStatus === "disabled" ? <StatusPill tone="warning" size="xs">{t("disabled")}</StatusPill> : null}
                      {member.profileStatus === "deleted" ? <StatusPill tone="muted" size="xs">{t("deleted")}</StatusPill> : null}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {member.emailMasked}
                      {member.jobTitle ? ` · ${member.jobTitle}` : ""}
                      {" · "}
                      {t("lastLogin")}: {member.firstLoginAt ? relative(member.firstLoginAt) : t("neverLoggedIn")}
                      {" · "}
                      {t("joined")} {date(member.joinedAt)}
                    </p>
                  </div>
                  {canEdit && member.status === "active" ? (
                    <div className="flex items-center gap-1">
                      <select
                        aria-label={t("changeRole")}
                        value={member.role}
                        onChange={(e) => void patch({ userId: member.userId, role: e.target.value })}
                        className={selectClass}
                      >
                        {ROLES.map((role) => (
                          <option key={role} value={role}>{t(`roles.${role}`)}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        aria-label={t("remove")}
                        title={t("remove")}
                        onClick={() => {
                          if (confirm(t("removeConfirm"))) void patch({ userId: member.userId, remove: true });
                        }}
                        className="inline-flex size-8 items-center justify-center rounded-md text-oboya-blue-dark/60 hover:bg-oboya-soft-white hover:text-oboya-orange"
                      >
                        <UserX className="size-4" />
                      </button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className={`${cardClass} p-5`}>
        <h2 className="mb-4 text-sm font-semibold text-oboya-blue-dark">{t("invites")}</h2>
        {canEdit ? (
          <form onSubmit={sendInvite} className="mb-4 space-y-2 rounded-xl border border-border/60 p-3">
            <p className="text-xs font-medium text-oboya-blue-dark">{t("invite")}</p>
            <input
              type="email"
              required
              maxLength={254}
              aria-label={t("inviteEmail")}
              placeholder={t("inviteEmail")}
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm"
            />
            <div className="flex items-center gap-2">
              <select aria-label={t("inviteRole")} value={inviteRole} onChange={(e) => setInviteRole(e.target.value as CompanyMemberRole)} className={selectClass}>
                {ROLES.map((role) => (
                  <option key={role} value={role}>{t(`roles.${role}`)}</option>
                ))}
              </select>
              <button type="submit" disabled={sending || !inviteEmail} className="ml-auto h-8 rounded-md bg-oboya-blue px-3 text-xs font-medium text-white disabled:opacity-50">
                {t("inviteSend")}
              </button>
            </div>
          </form>
        ) : null}
        {invites.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("noInvites")}</p>
        ) : (
          <ul className="space-y-2">
            {invites.map((invite) => (
              <li key={invite.id} className="flex items-center gap-2 rounded-xl border border-border/60 p-3 text-sm">
                <Mail className="size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-oboya-blue-dark">{invite.emailMasked}</p>
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <MemberRolePill role={invite.role} />
                    {invite.expired ? t("expired") : t("expires", { date: date(invite.expiresAt) })}
                  </p>
                </div>
                {canEdit ? (
                  <button type="button" aria-label={t("resend")} title={t("resend")} onClick={() => void resend(invite)} className="inline-flex size-8 items-center justify-center rounded-md text-oboya-blue-dark/60 hover:bg-oboya-soft-white hover:text-oboya-blue">
                    <RotateCw className="size-4" />
                  </button>
                ) : null}
                {canEdit ? (
                  <button type="button" aria-label={t("revoke")} title={t("revoke")} onClick={() => void revoke(invite)} className="inline-flex size-8 items-center justify-center rounded-md text-oboya-blue-dark/60 hover:bg-oboya-soft-white hover:text-oboya-orange">
                    <Trash2 className="size-4" />
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
