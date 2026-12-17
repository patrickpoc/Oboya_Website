"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, Download, RefreshCw, RotateCcw, Send } from "lucide-react";
import { toast } from "sonner";
import { StatusPill, type PillTone } from "@/components/admin/common";
import { apiJson, cardClass, useFormatters } from "@/components/admin/customers/shared";
import { Can } from "@/components/admin/permissions/Can";
import { Button } from "@/components/ui/button";
import type { AdminOrderDetail, AdminPaymentAttempt } from "@/lib/cms/orders/types";
import { formatShopPrice } from "@/lib/shop/format-price";
import { downloadExport } from "./download";

const TONE: Record<string, PillTone> = {
  approved: "success", pending: "warning", created: "muted", redirected: "muted", rejected: "danger", expired: "muted",
  cancelled: "muted", refunded: "info", partially_refunded: "info", charged_back: "danger", in_mediation: "danger",
  sent: "success", failed: "warning", dead: "danger", skipped: "muted",
};

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <div className="min-w-0">
      <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="break-words font-medium text-oboya-blue-dark">{value}</dd>
    </div>
  );
}

export function PaymentPanel({ order, onChange }: { order: AdminOrderDetail; onChange: (next: AdminOrderDetail) => void }) {
  const t = useTranslations("admin.orders.payment");
  const tStatus = useTranslations("admin.orders.attemptStatus_");
  const tAdmin = useTranslations("admin.orders");
  const { dateTime } = useFormatters();
  const [busy, setBusy] = useState(false);
  const [sensitive, setSensitive] = useState(false);
  const refundRequest = useRef<{ key: string; id: string } | null>(null);
  const payment = order.payment;
  if (!payment) return null;

  const run = async (url: string, body: unknown, ok: string) => {
    setBusy(true);
    try {
      const data = await apiJson<{ order?: AdminOrderDetail }>(url, { method: "POST", body: JSON.stringify(body) });
      if (data.order) onChange(data.order);
      toast.success(ok);
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      toast.error(t.has(`errors.${message}`) ? t(`errors.${message}`) : message || t("refundFailed"));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const refund = (a: AdminPaymentAttempt) => {
    const raw = window.prompt(t("refundPrompt", { max: formatShopPrice(a.refundable, a.currency) }), String(a.refundable));
    if (raw === null) return;
    const amount = Number(raw.replace(",", "."));
    if (!Number.isFinite(amount) || amount <= 0) return toast.error(t("errors.amount_exceeds_remaining"));
    const reason = window.prompt(t("refundReason")) ?? "";
    if (!window.confirm(t("refundConfirm", { amount: formatShopPrice(amount, a.currency) }))) return;
    // Same attempt + amount keeps the same request id until it succeeds, so retries and double clicks cannot refund twice.
    const key = `${a.id}:${amount}`;
    if (refundRequest.current?.key !== key) refundRequest.current = { key, id: crypto.randomUUID() };
    void run(`/api/cms/orders/${order.id}/refund`, { attemptId: a.id, requestId: refundRequest.current.id, amount, reason }, t("refundDone")).then((ok) => {
      if (ok) refundRequest.current = null;
    });
  };

  const exportOrder = async (format: "csv" | "xlsx" | "json") => {
    try {
      await downloadExport(`/api/cms/orders/${order.id}/export?format=${format}${sensitive ? "&sensitive=1" : ""}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tAdmin("export.failed"));
    }
  };

  const money = (v: number | null, currency: string) => (v === null ? null : formatShopPrice(v, currency));
  const mixed = payment.attempts.find((a) => a.mixedCart && a.allocations.length > 0);

  return (
    <section className={`${cardClass} space-y-4 p-5`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-oboya-blue-dark">{t("title")}</h2>
        <Can module="payments" action="edit">
          <div className="flex flex-wrap items-center gap-1.5">
            <label className="flex items-center gap-1 text-xs text-muted-foreground">
              <input type="checkbox" checked={sensitive} onChange={(e) => setSensitive(e.target.checked)} /> {tAdmin("export.sensitive")}
            </label>
            {(["csv", "xlsx", "json"] as const).map((f) => (
              <Button key={f} variant="outline" size="sm" className="h-8 gap-1 rounded-full text-xs uppercase" onClick={() => void exportOrder(f)}>
                <Download className="size-3" /> {f}
              </Button>
            ))}
          </div>
        </Can>
      </div>

      <div className="flex flex-wrap gap-2">
        {payment.duplicatePayment ? (
          <StatusPill tone="danger" size="xs"><AlertTriangle className="size-3" /> {t("flags.duplicatePayment")}</StatusPill>
        ) : null}
        {order.needsStaffAction ? <StatusPill tone="danger" size="xs"><AlertTriangle className="size-3" /> {t("flags.needsStaffAction")}</StatusPill> : null}
      </div>

      {mixed ? (
        <div className="rounded-xl border border-oboya-yellow-dark/40 bg-oboya-yellow-light/30 p-3 text-xs text-oboya-blue-dark">
          <p className="font-semibold">{t("mixedCart.title")}</p>
          <p className="mt-0.5">{t("mixedCart.body", { account: mixed.accountSlug ?? "" })}</p>
          <ul className="mt-2 space-y-1">
            {mixed.allocations.map((e) => (
              <li key={e.accountSlug} className="flex flex-wrap justify-between gap-2 tabular-nums">
                <span>{e.legalEntityName || e.accountSlug} <span className="text-muted-foreground">({e.skus.join(", ")})</span></span>
                <span className="font-medium">{formatShopPrice(e.amount, mixed.currency)} · {e.percent}%</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <ol className="space-y-3">
        {payment.attempts.map((a) => (
          <li key={a.id} className="rounded-xl border border-border/60 p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-semibold text-oboya-blue-dark">
                {t("attempt", { no: a.attemptNo })} <StatusPill tone={TONE[a.status] ?? "neutral"} size="xs">{tStatus(a.status as "approved")}</StatusPill>
              </span>
              <span className="tabular-nums font-medium">{formatShopPrice(a.amount, a.currency)}</span>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-3">
              <Field label={t("gateway")} value={`${tAdmin(`gateways.${a.gateway as "mercadopago"}`)} · ${a.environment}`} />
              <Field label={t("account")} value={a.legalEntityName ? `${a.legalEntityName} (${a.accountSlug})` : a.accountSlug} />
              <Field label={t("taxId")} value={a.taxId} />
              <Field label={t("preferenceId")} value={a.preferenceId} />
              <Field label={t("sessionId")} value={a.sessionId} />
              <Field label={t("paymentId")} value={a.paymentId} />
              <Field label={t("method")} value={[a.paymentMethod, a.paymentType].filter(Boolean).join(" · ")} />
              <Field label={t("installments")} value={a.installments ? `${a.installments}x` : null} />
              <Field label={t("gross")} value={money(a.amount, a.currency)} />
              <Field label={t("fee")} value={money(a.feeAmount, a.currency)} />
              <Field label={t("net")} value={money(a.netAmount, a.currency)} />
              <Field label={t("refunded")} value={a.refundedAmount > 0 ? money(a.refundedAmount, a.currency) : null} />
              <Field label={t("releaseDate")} value={a.moneyReleaseDate ? dateTime(a.moneyReleaseDate) : null} />
              <Field label={t("stock")} value={t(`stockState.${a.stockState as "none"}`)} />
              <Field label={t("providerStatus")} value={[a.providerStatus, a.providerStatusDetail].filter(Boolean).join(" / ")} />
              <Field label={t("createdAt")} value={dateTime(a.createdAt)} />
              <Field label={t("approvedAt")} value={a.approvedAt ? dateTime(a.approvedAt) : null} />
            </dl>
            <Can module="payments" action="edit">
              <div className="mt-3 flex flex-wrap gap-2">
                {a.gateway === "mercadopago" ? (
                  <Button variant="outline" size="sm" disabled={busy} className="h-9 gap-1.5 rounded-full text-xs" onClick={() => void run(`/api/cms/orders/${order.id}/payment/sync`, { attemptId: a.id }, t("resyncDone"))}>
                    <RefreshCw className="size-3.5" /> {t("resync")}
                  </Button>
                ) : null}
                {a.refundable > 0 ? (
                  <Button variant="outline" size="sm" disabled={busy} className="h-9 gap-1.5 rounded-full text-xs text-oboya-orange hover:text-oboya-orange" onClick={() => refund(a)}>
                    <RotateCcw className="size-3.5" /> {t("refund")} ({formatShopPrice(a.refundable, a.currency)})
                  </Button>
                ) : null}
              </div>
            </Can>
          </li>
        ))}
      </ol>

      <div>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("refunds")}</h3>
        {payment.refunds.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("noRefunds")}</p>
        ) : (
          <ul className="divide-y divide-border/60 text-xs">
            {payment.refunds.map((r) => (
              <li key={r.id} className="flex flex-wrap justify-between gap-2 py-1.5">
                <span>{r.actorLabel ?? "—"} · {dateTime(r.createdAt)}{r.reason ? ` · ${r.reason}` : ""}</span>
                <span className="tabular-nums font-medium">{formatShopPrice(r.amount, order.currency)} · {r.status}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("outbox")}</h3>
        {payment.outbox.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("noOutbox")}</p>
        ) : (
          <ul className="divide-y divide-border/60 text-xs">
            {payment.outbox.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                <span className="min-w-0">
                  <span className="font-mono">{o.target}</span> · {o.event} · {dateTime(o.createdAt)} · {t("outboxAttempts", { count: o.attempts })}
                  {o.lastError ? <span className="text-oboya-orange"> · {o.lastError}</span> : null}
                </span>
                <span className="flex items-center gap-2">
                  <StatusPill tone={TONE[o.status] ?? "neutral"} size="xs">{o.status}</StatusPill>
                  {o.target === "crm" ? (
                    <Can module="payments" action="edit">
                      <Button variant="ghost" size="sm" disabled={busy} className="h-8 gap-1 rounded-full text-xs" onClick={() => void run(`/api/cms/orders/${order.id}/payment/outbox/${o.id}/resend`, {}, t("resendDone"))}>
                        <Send className="size-3" /> {t("resend")}
                      </Button>
                    </Can>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
