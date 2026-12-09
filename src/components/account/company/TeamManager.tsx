"use client";

import { Mail, RefreshCw, Trash2, UserMinus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAccountFormat } from "@/components/account/use-account-format";
import { useRouter } from "@/i18n/navigation";
import { canAssignRole, canModifyMember, EMAIL_RE, MEMBER_ROLES } from "@/lib/account/company.shared";
import type { CompanyMemberRole, TeamInvite, TeamMember } from "@/lib/account/types";
import { accountRequest, CARD_CLASS, FIELD_CLASS, PRIMARY_BTN, SECONDARY_BTN, SELECT_CLASS } from "./api";

/** Members, pending invites and the invite form. Role rules mirror the DB (owner-only owner changes, last owner). */
export function TeamManager({
  members, invites, role, canManage,
}: { members: TeamMember[]; invites: TeamInvite[]; role: CompanyMemberRole; canManage: boolean }) {
  const t = useTranslations("account.team");
  const { date } = useAccountFormat();
  const router = useRouter();
  const assignable = MEMBER_ROLES.filter((r) => canAssignRole(role, r));
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<CompanyMemberRole>(assignable.includes("buyer") ? "buyer" : (assignable[0] ?? "viewer"));
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [emailBad, setEmailBad] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const ok = (text: string) => { setMessage({ kind: "ok", text }); setConfirm(null); router.refresh(); };
  const fail = (res: Awaited<ReturnType<typeof accountRequest>>) => {
    if (res.data.error === "company_incomplete") return setMessage({ kind: "error", text: t("errors.incompleteCompany") });
    const key = res.data.error && res.data.error in (t.raw("errors") as object) ? res.data.error : "generic";
    setMessage({ kind: "error", text: t(`errors.${key}` as "errors.generic") });
  };
  async function run(id: string, fn: () => ReturnType<typeof accountRequest>, success: string) {
    setBusy(id);
    setMessage(null);
    const res = await fn();
    setBusy(null);
    if (res.ok) ok(success);
    else fail(res);
  }

  async function invite() {
    const value = email.trim().toLowerCase();
    if (!EMAIL_RE.test(value)) return setEmailBad(true);
    setEmailBad(false);
    await run("invite", () => accountRequest("POST", "/api/account/team/invites", { email: value, role: inviteRole }), t("sent"));
    setEmail("");
  }

  return (
    <div className="space-y-5">
      {!canManage && <p className="rounded-xl bg-oboya-soft-white p-3 text-sm text-oboya-blue-dark/80">{t("readOnly")}</p>}
      <div aria-live="polite" role="status" className="min-h-5 text-sm">
        {message && <p className={message.kind === "ok" ? "font-medium text-oboya-green" : "font-medium text-oboya-orange"}>{message.text}</p>}
      </div>

      <section className={CARD_CLASS} aria-labelledby="team-members">
        <h2 id="team-members" className="text-base font-semibold text-oboya-blue-dark">{t("membersTitle")}</h2>
        {members.length <= 1 && <p className="mt-1 text-sm text-oboya-blue-dark/70">{t("empty.body")}</p>}
        <ul className="mt-3 divide-y divide-border/60">
          {members.map((m) => {
            const label = m.name || m.email || t("nameMissing");
            const editable = canManage && !m.isSelf && canModifyMember(role, m.role);
            return (
              <li key={m.userId} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 text-sm">
                  <p className="font-semibold break-words text-oboya-blue-dark">{label}{m.isSelf && <span className="ml-2 rounded-full bg-oboya-soft-white px-2 py-0.5 text-xs font-medium">{t("you")}</span>}</p>
                  {m.email && m.name && <p className="break-all text-oboya-blue-dark/70">{m.email}</p>}
                  <p className="text-xs text-oboya-blue-dark/60">{t("since", { date: date(m.since) })}</p>
                </div>
                {editable ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={t("changeRole", { name: label })} value={m.role} disabled={busy === m.userId}
                      onChange={(e) => void run(m.userId, () => accountRequest("PATCH", `/api/account/team/members/${m.userId}`, { role: e.target.value }), t("roleChanged"))}
                      className={`${SELECT_CLASS} !w-auto min-w-32`}
                    >
                      {MEMBER_ROLES.filter((r) => canAssignRole(role, r) || r === m.role).map((r) => <option key={r} value={r} disabled={!canAssignRole(role, r)}>{t(`roles.${r}`)}</option>)}
                    </select>
                    {confirm === m.userId ? (
                      <>
                        <p className="w-full text-sm">{t("removeConfirm", { name: label })}</p>
                        <Button type="button" disabled={busy === m.userId} onClick={() => void run(m.userId, () => accountRequest("DELETE", `/api/account/team/members/${m.userId}`), t("removed"))} className="h-11 rounded-full bg-oboya-orange px-4 text-white hover:bg-oboya-orange/90">{t("removeYes")}</Button>
                        <Button type="button" variant="outline" onClick={() => setConfirm(null)} className={SECONDARY_BTN}>{t("cancel")}</Button>
                      </>
                    ) : (
                      <Button type="button" variant="outline" onClick={() => setConfirm(m.userId)} className={SECONDARY_BTN}><UserMinus className="size-4" aria-hidden />{t("remove")}</Button>
                    )}
                  </div>
                ) : (
                  <span className="w-fit rounded-full bg-oboya-blue/10 px-3 py-1 text-xs font-semibold text-oboya-blue">{t(`roles.${m.role}`)}</span>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {canManage && (
        <>
          <section className={CARD_CLASS} aria-labelledby="team-invites">
            <h2 id="team-invites" className="text-base font-semibold text-oboya-blue-dark">{t("invitesTitle")}</h2>
            {invites.length === 0 ? (
              <p className="mt-1 text-sm text-oboya-blue-dark/70">{t("invitesEmpty")}</p>
            ) : (
              <ul className="mt-3 divide-y divide-border/60">
                {invites.map((i) => (
                  <li key={i.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 text-sm">
                      <p className="flex items-center gap-2 font-semibold break-all text-oboya-blue-dark"><Mail className="size-4 shrink-0" aria-hidden />{i.email}</p>
                      <p className="text-xs text-oboya-blue-dark/60">
                        {t(`roles.${i.role}`)} · {i.expired ? <span className="font-semibold text-oboya-orange">{t("expired")}</span> : t("expiresOn", { date: date(i.expiresAt) })}
                      </p>
                    </div>
                    {canAssignRole(role, i.role) && (
                      <div className="flex flex-wrap gap-2">
                        <Button type="button" variant="outline" disabled={busy === i.id} onClick={() => void run(i.id, () => accountRequest("POST", `/api/account/team/invites/${i.id}`), t("resent"))} className={SECONDARY_BTN}><RefreshCw className="size-4" aria-hidden />{t("resend")}</Button>
                        <Button type="button" variant="outline" disabled={busy === i.id} onClick={() => void run(i.id, () => accountRequest("DELETE", `/api/account/team/invites/${i.id}`), t("revoked"))} className={SECONDARY_BTN}><Trash2 className="size-4" aria-hidden />{t("revoke")}</Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <form className={`${CARD_CLASS} space-y-4`} noValidate aria-labelledby="team-invite-form" onSubmit={(e) => { e.preventDefault(); void invite(); }}>
            <h2 id="team-invite-form" className="text-base font-semibold text-oboya-blue-dark">{t("inviteTitle")}</h2>
            <div className="space-y-1.5">
              <Label htmlFor="team-email">{t("email")}</Label>
              <Input id="team-email" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={emailBad || undefined} className={FIELD_CLASS} />
              {emailBad && <p role="alert" className="text-xs font-medium text-oboya-orange">{t("emailInvalid")}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="team-role">{t("role")}</Label>
              <select id="team-role" value={inviteRole} onChange={(e) => setInviteRole(e.target.value as CompanyMemberRole)} aria-describedby="team-role-help" className={SELECT_CLASS}>
                {assignable.map((r) => <option key={r} value={r}>{t(`roles.${r}`)}</option>)}
              </select>
              <p id="team-role-help" className="text-xs text-oboya-blue-dark/60">{t(`roleHelp.${inviteRole}`)}</p>
            </div>
            <Button type="submit" disabled={busy === "invite"} className={`${PRIMARY_BTN} w-full sm:w-auto`}>{busy === "invite" ? t("sending") : t("send")}</Button>
          </form>
        </>
      )}
    </div>
  );
}
