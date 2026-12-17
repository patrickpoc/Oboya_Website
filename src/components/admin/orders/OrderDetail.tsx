"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowLeft, Download, ExternalLink, Send } from "lucide-react";
import { toast } from "sonner";
import { EmptyState, ErrorState, FormSkeleton, StatusPill } from "@/components/admin/common";
import { OrderStatusPill, apiJson, cardClass, selectClass, useCustomerSection, useFormatters } from "@/components/admin/customers/shared";
import { AccessDenied } from "@/components/admin/permissions/AccessDenied";
import { Can } from "@/components/admin/permissions/Can";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAdminDocumentTitle } from "@/lib/cms/admin-document-title";
import type { AdminOrderDetail } from "@/lib/cms/orders/types";
import { formatShopPrice } from "@/lib/shop/format-price";
import { cn } from "@/lib/utils";
import { PaymentPanel } from "./PaymentPanel";
import { QuotePanel } from "./QuotePanel";

const CONFIRM = new Set(["cancel", "close", "expire"]);

export function OrderDetail({ id }: { id: string }) {
  const t = useTranslations("admin.orders");
  const tCommon = useTranslations("admin.common");
  const tStatus = useTranslations("admin.customers.detail.orders.status_");
  const { date, dateTime } = useFormatters();
  const section = useCustomerSection<{ order: AdminOrderDetail }>(`/api/cms/orders/${id}`);
  const staff = useCustomerSection<{ users: { id: string; name: string }[] }>("/api/cms/orders/assignees");
  const order = section.data?.order ?? null;
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState("");
  useAdminDocumentTitle(order?.reference ?? t("title"));

  const set = (next: AdminOrderDetail) => section.setData({ order: next });
  const call = async (url: string, init: RequestInit, ok: string) => {
    setBusy(true);
    try {
      const data = await apiJson<{ order?: AdminOrderDetail }>(url, init);
      if (data.order) set(data.order);
      toast.success(ok);
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tCommon("updateFailed"));
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (section.loading && !order) return <FormSkeleton sections={2} fields={4} />;
  if (section.error && !order) {
    return section.error.includes("not found") ? (
      <EmptyState title={t("detail.notFound")} action={<BackLink label={t("detail.back")} />} />
    ) : (
      <ErrorState message={section.error} onRetry={section.reload} />
    );
  }
  if (!order) return null;

  const sendReply = async () => {
    const body = reply.trim();
    if (!body) return;
    setBusy(true);
    try {
      await apiJson(`/api/cms/orders/${id}/messages`, { method: "POST", body: JSON.stringify({ body }) });
      setReply("");
      toast.success(t("messages.sent"));
      section.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("messages.sendFailed"));
    } finally {
      setBusy(false);
    }
  };

  const download = async (versionId: string) => {
    try {
      const data = await apiJson<{ url: string }>(`/api/cms/orders/${id}/versions/${versionId}/document`);
      window.open(data.url, "_blank", "noopener,noreferrer");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("quote.downloadFailed"));
    }
  };

  const unread = order.messages.some((m) => m.authorType === "customer" && !m.readByStaffAt);
  const label = (kind: string) => (t.has(`events.${kind}`) ? t(`events.${kind}`) : kind);

  return (
    <Can module="customers" action="view" fallback={<AccessDenied />}>
      <div className="mb-5 space-y-3">
        <BackLink label={t("detail.back")} />
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="flex flex-wrap items-center gap-2 font-display text-2xl font-semibold text-oboya-blue-dark">
              <span className="font-mono">{order.reference}</span> <OrderStatusPill status={order.status} />
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <Link href={`/admin/customers/${order.companyId}`} className="font-medium text-oboya-blue-light hover:underline">{order.companyName}</Link>
              <span>{order.countryCode}</span>
              <span>{t("detail.created", { date: dateTime(order.createdAt) })}</span>
              {order.submissionId ? (
                <Link href={`/admin/forms/quotes/${order.submissionId}`} className="inline-flex items-center gap-1 text-oboya-blue-light hover:underline">
                  {t("detail.openLead")} <ExternalLink className="size-3" />
                </Link>
              ) : null}
              <Link href={`/admin/customers/${order.companyId}?tab=notes`} className="text-oboya-blue-light hover:underline">{t("detail.internalNotes")}</Link>
            </p>
          </div>
          <Can module="customers" action="edit">
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                {t("detail.assignTo")}
                <select
                  value={order.assigneeId ?? ""}
                  disabled={busy}
                  onChange={(e) => void call(`/api/cms/orders/${id}`, { method: "PATCH", body: JSON.stringify({ assigneeId: e.target.value || null }) }, t("detail.assigned"))}
                  className={`${selectClass} h-10 md:h-8`}
                >
                  <option value="">{t("filters.unassigned")}</option>
                  {(staff.data?.users ?? []).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              </label>
              {order.actions.map((action) => (
                <Button
                  key={action} variant="outline" size="sm" disabled={busy}
                  className={cn("h-10 rounded-full md:h-8", action === "cancel" && "text-oboya-orange hover:text-oboya-orange")}
                  onClick={() => {
                    if (CONFIRM.has(action) && !confirm(t("actions.confirm", { action: t(`actions.${action}`) }))) return;
                    void call(`/api/cms/orders/${id}/transition`, { method: "POST", body: JSON.stringify({ action }) }, t("actions.done"));
                  }}
                >
                  {t(`actions.${action}`)}
                </Button>
              ))}
            </div>
          </Can>
        </div>
        <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <StatusPill tone={order.crmSync.status === "failed" ? "danger" : order.crmSync.status === "sent" ? "success" : "muted"} size="xs">
            {t("detail.crm", { status: t(`crm.${order.crmSync.status}`) })}
          </StatusPill>
          {order.crmSync.status === "failed" && order.crmSync.lastError ? <span>{order.crmSync.lastError}</span> : null}
          {order.assigneeName ? <span>{t("detail.assignee", { name: order.assigneeName })}</span> : null}
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <section className={`${cardClass} p-5`}>
            <h2 className="mb-3 text-sm font-semibold text-oboya-blue-dark">{t("detail.items")}</h2>
            <ul className="divide-y divide-border/60 text-sm">
              {order.items.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-oboya-blue-dark">{item.name}</p>
                    <p className="text-xs text-muted-foreground">{item.sku}</p>
                  </div>
                  <span className="shrink-0 tabular-nums text-xs">{item.quantity}{item.unit ? ` ${item.unit}` : ""}</span>
                </li>
              ))}
            </ul>
            {order.notes ? <p className="mt-3 whitespace-pre-wrap rounded-lg bg-oboya-soft-white p-3 text-xs text-oboya-blue-dark">{order.notes}</p> : null}
          </section>

          <PaymentPanel order={order} onChange={set} />

          {order.canPublish ? (
            <Can module="customers" action="edit"><QuotePanel key={order.versions.length} order={order} onPublished={set} /></Can>
          ) : null}

          <section className={`${cardClass} p-5`}>
            <h2 className="mb-3 text-sm font-semibold text-oboya-blue-dark">{t("detail.versions")}</h2>
            {order.versions.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("detail.noVersions")}</p>
            ) : (
              <ul className="space-y-2">
                {order.versions.map((v) => (
                  <li key={v.id} className="rounded-xl border border-border/60 p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-oboya-blue-dark">
                        {t("detail.version", { version: v.version })} <StatusPill tone={v.status === "published" ? "highlight" : v.status === "accepted" ? "success" : "muted"} size="xs">{t(`versionStatus.${v.status}`)}</StatusPill>
                      </span>
                      <span className="tabular-nums">{v.total === null ? t("quote.onRequest") : formatShopPrice(v.total, v.currency)}</span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {v.publishedByLabel} · {date(v.publishedAt)}{v.validUntil ? ` · ${t("detail.validUntil", { date: date(v.validUntil) })}` : ""}
                    </p>
                    {v.customerNote ? <p className="mt-2 whitespace-pre-wrap text-xs">{v.customerNote}</p> : null}
                    {v.hasDocument ? (
                      <Button variant="ghost" size="sm" className="mt-2 h-9 gap-1.5 rounded-full text-xs" onClick={() => void download(v.id)}>
                        <Download className="size-3.5" /> {t("quote.downloadPdf")}
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={`${cardClass} flex flex-col`}>
            <div className="flex items-center justify-between border-b border-border/60 p-4">
              <h2 className="text-sm font-semibold text-oboya-blue-dark">{t("messages.title")}</h2>
              {unread ? (
                <Can module="customers" action="edit">
                  <Button variant="ghost" size="sm" className="h-8 rounded-full text-xs" onClick={() => void call(`/api/cms/orders/${id}/messages`, { method: "PATCH" }, t("messages.marked")).then((ok) => ok && section.reload())}>
                    {t("messages.markRead")}
                  </Button>
                </Can>
              ) : null}
            </div>
            {order.messages.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">{t("messages.empty")}</p>
            ) : (
              <ol className="max-h-[50dvh] space-y-3 overflow-y-auto p-4" aria-live="polite">
                {order.messages.map((m) => {
                  const mine = m.authorType === "staff";
                  return (
                    <li key={m.id} className={cn("flex", mine ? "justify-end" : "justify-start")}>
                      <div className={cn("max-w-[85%] rounded-2xl px-4 py-2.5 text-sm shadow-sm", mine ? "rounded-br-md bg-oboya-blue text-white" : "rounded-bl-md bg-oboya-soft-white text-oboya-blue-dark", !mine && !m.readByStaffAt && "ring-2 ring-oboya-orange/50")}>
                        <p className={cn("mb-1 text-[11px]", mine ? "text-white/80" : "text-muted-foreground")}>
                          <span className="font-semibold">{m.authorLabel ?? (mine ? t("messages.staff") : t("messages.customer"))}</span> · {dateTime(m.createdAt)}
                        </p>
                        <p className="whitespace-pre-wrap break-words">{m.body}</p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
            {order.status !== "closed" ? (
              <Can module="customers" action="edit">
                <form className="flex flex-col gap-2 border-t border-border/60 p-3 sm:flex-row sm:items-end" onSubmit={(e) => { e.preventDefault(); void sendReply(); }}>
                  <Textarea value={reply} onChange={(e) => setReply(e.target.value)} maxLength={5000} rows={2} placeholder={t("messages.placeholder")} className="min-h-11 flex-1 resize-y bg-white text-sm" />
                  <Button type="submit" disabled={busy || !reply.trim()} className="h-11 gap-1.5 rounded-full bg-oboya-green hover:bg-oboya-green/90 sm:h-10">
                    <Send className="size-4" /> {t("messages.send")}
                  </Button>
                </form>
              </Can>
            ) : null}
          </section>
        </div>

        <section className={`${cardClass} h-fit p-5`}>
          <h2 className="mb-3 text-sm font-semibold text-oboya-blue-dark">{t("detail.timeline")}</h2>
          <ol className="space-y-3 border-l border-border/60 pl-4 text-sm">
            {order.events.map((e) => (
              <li key={e.id} className="relative">
                <span className="absolute -left-[1.3rem] top-1.5 size-2 rounded-full bg-oboya-blue" aria-hidden />
                <p className="font-medium text-oboya-blue-dark">{label(e.kind)}{e.toStatus && e.fromStatus ? ` → ${tStatus(e.toStatus)}` : ""}</p>
                <p className="text-xs text-muted-foreground">{e.actorLabel ?? t(`actors.${e.actorType}`)} · {dateTime(e.createdAt)}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </Can>
  );
}

function BackLink({ label }: { label: string }) {
  return (
    <Link href="/admin/orders" className={buttonVariants({ variant: "ghost", size: "sm", className: "-ml-2 h-8 gap-1 rounded-full text-xs text-muted-foreground" })}>
      <ArrowLeft className="size-3.5" /> {label}
    </Link>
  );
}
