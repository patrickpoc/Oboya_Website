"use client";

import { AlertTriangle, CheckCircle2, Clock, FileText } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { ReorderButton } from "@/components/account/orders/ReorderButton";
import { useAccountFormat } from "@/components/account/use-account-format";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { availableActions } from "@/lib/account/order-lifecycle";
import type { CustomerActionKind, OrderDetail, OrderStatus } from "@/lib/account/types";
import { cn } from "@/lib/utils";

type Props = {
  order: OrderDetail;
  onTransition: (status: OrderStatus) => void;
  /** Render only the buttons (for the mobile sticky bar). */
  barOnly?: boolean;
};

type DialogKind = Exclude<CustomerActionKind, never> | null;

function copyFor(status: OrderStatus): { title: string; body: string; icon: typeof Clock; tone: string } {
  switch (status) {
    case "quoted": return { title: "quotedTitle", body: "quotedBody", icon: FileText, tone: "border-oboya-orange/50 bg-oboya-orange/5" };
    case "submitted": return { title: "submittedTitle", body: "submittedBody", icon: Clock, tone: "border-oboya-blue/30 bg-oboya-blue/5" };
    case "under_review": return { title: "underReviewTitle", body: "underReviewBody", icon: Clock, tone: "border-oboya-blue/30 bg-oboya-blue/5" };
    case "revision_requested": return { title: "revisionTitle", body: "revisionBody", icon: Clock, tone: "border-oboya-blue/30 bg-oboya-blue/5" };
    case "accepted": case "in_production": case "shipped": case "delivered":
      return { title: "acceptedTitle", body: "acceptedBody", icon: CheckCircle2, tone: "border-oboya-green/40 bg-oboya-green/5" };
    case "awaiting_payment": return { title: "awaitingPaymentTitle", body: "awaitingPaymentBody", icon: Clock, tone: "border-oboya-orange/50 bg-oboya-orange/5" };
    case "paid": return { title: "paidTitle", body: "paidBody", icon: CheckCircle2, tone: "border-oboya-green/40 bg-oboya-green/5" };
    case "expired": return { title: "expiredTitle", body: "expiredBody", icon: AlertTriangle, tone: "border-oboya-yellow-dark/30 bg-oboya-yellow-light/20" };
    default: return { title: "closedTitle", body: "closedBody", icon: CheckCircle2, tone: "border-border/60 bg-white" };
  }
}

/** Status-driven "what happens next" card with the customer actions allowed by the lifecycle matrix. */
export function NextActionCard({ order, onTransition, barOnly = false }: Props) {
  const t = useTranslations("account.order.nextAction");
  const tOrder = useTranslations("account.order");
  const tErr = useTranslations("account.order.errors");
  const { date } = useAccountFormat();
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [message, setMessage] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fieldId = useId();

  const actions = order.canAct ? (availableActions("customer", order.status) as CustomerActionKind[]) : [];
  const canReorder = ["closed", "declined", "expired", "cancelled", "accepted", "delivered"].includes(order.status);
  const { title, body, icon: Icon, tone } = copyFor(order.status);

  function openDialog(kind: CustomerActionKind) {
    setMessage("");
    setConsent(false);
    setError(null);
    setDialog(kind);
  }

  async function submit() {
    if (!dialog || busy) return;
    if (dialog === "accept" && !consent) return setError(tErr("consentRequired"));
    if (dialog === "request_revision" && !message.trim()) return setError(tErr("messageRequired"));
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/account/orders/${order.id}/transition`, {
        method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: dialog, message: message.trim() || undefined, consent: dialog === "accept" ? consent : undefined }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const code = typeof json.error === "string" ? json.error : "generic";
        setError(tErr.has(code) ? tErr(code) : tErr("generic"));
        return;
      }
      setDialog(null);
      onTransition(json.status as OrderStatus);
    } catch {
      setError(tErr("generic"));
    } finally {
      setBusy(false);
    }
  }

  const buttons = (
    <>
      {actions.includes("accept") ? (
        <Button type="button" onClick={() => openDialog("accept")} className="h-11 flex-1 rounded-full bg-oboya-green px-5 text-oboya-blue-dark hover:bg-oboya-green-light sm:flex-none">
          {t("accept")}
        </Button>
      ) : null}
      {actions.includes("request_revision") ? (
        <Button type="button" variant="outline" onClick={() => openDialog("request_revision")} className="h-11 flex-1 rounded-full border-oboya-blue bg-white px-5 text-oboya-blue hover:bg-oboya-blue/5 sm:flex-none">
          {t("requestRevision")}
        </Button>
      ) : null}
      {actions.includes("decline") ? (
        <Button type="button" variant="ghost" onClick={() => openDialog("decline")} className="h-11 rounded-full px-5 text-oboya-blue-dark/80">
          {t("decline")}
        </Button>
      ) : null}
      {actions.includes("cancel") ? (
        <Button type="button" variant="ghost" onClick={() => openDialog("cancel")} className="h-11 rounded-full px-5 text-oboya-blue-dark/80">
          {t("cancel")}
        </Button>
      ) : null}
      {canReorder ? <ReorderButton endpoint={`/api/account/orders/${order.id}/reorder`} variant={actions.length ? "outline" : "primary"} /> : null}
    </>
  );

  const dialogCopy = dialog === "accept" ? "accept" : dialog === "decline" ? "decline" : dialog === "request_revision" ? "revision" : "cancelDialog";

  const dialogs = (
    <Dialog open={dialog !== null} onOpenChange={(o) => !o && setDialog(null)}>
      <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{tOrder(`${dialogCopy}.title`, { version: order.currentQuoteVersion })}</DialogTitle>
          <DialogDescription>{tOrder(`${dialogCopy}.body`, { reference: order.reference })}</DialogDescription>
        </DialogHeader>
        {dialog === "accept" ? (
          <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-border p-3 text-sm text-oboya-blue-dark has-checked:border-oboya-green">
            <Checkbox checked={consent} onCheckedChange={(v) => setConsent(v === true)} className="mt-0.5" aria-describedby={error ? `${fieldId}-err` : undefined} />
            <span>{tOrder("accept.consent")}</span>
          </label>
        ) : null}
        {dialog === "decline" || dialog === "request_revision" ? (
          <div className="space-y-1.5">
            <Label htmlFor={fieldId}>{tOrder(dialog === "decline" ? "decline.reason" : "revision.message")}</Label>
            <Textarea id={fieldId} value={message} onChange={(e) => setMessage(e.target.value.slice(0, 5000))} rows={4} maxLength={5000} required={dialog === "request_revision"} aria-describedby={error ? `${fieldId}-err` : undefined} className="bg-white text-sm" />
          </div>
        ) : null}
        {error ? <p id={`${fieldId}-err`} role="alert" className="text-sm text-oboya-orange">{error}</p> : null}
        <DialogFooter className="gap-2 sm:gap-2">
          <Button type="button" variant="outline" onClick={() => setDialog(null)} className="h-11 rounded-full px-5">{tOrder("keep")}</Button>
          <Button
            type="button"
            onClick={() => void submit()}
            disabled={busy}
            className={cn("h-11 rounded-full px-5", dialog === "accept" ? "bg-oboya-green text-oboya-blue-dark hover:bg-oboya-green-light" : "bg-oboya-blue text-white hover:bg-oboya-blue-dark")}
          >
            {busy ? tOrder(`${dialogCopy}.working`) : tOrder(`${dialogCopy}.confirm`)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  if (barOnly) {
    return (
      <>
        <div className="flex flex-wrap gap-2">{buttons}</div>
        {dialogs}
      </>
    );
  }

  return (
    <section aria-labelledby="order-next-title" className={cn("rounded-2xl border p-4 shadow-[var(--shadow-card)] sm:p-5", tone)}>
      <div className="flex items-start gap-3">
        <Icon className="mt-0.5 size-5 shrink-0 text-oboya-blue-dark" aria-hidden />
        <div className="min-w-0 flex-1">
          <h2 id="order-next-title" className="text-base font-semibold text-oboya-blue-dark">{t(title)}</h2>
          <p className="mt-1 text-sm text-oboya-blue-dark/80">
            {t(body, {
              version: order.currentQuoteVersion,
              validUntil: order.quoteValidUntil ? date(order.quoteValidUntil) : "none",
              name: order.assigneeName ?? "none",
            })}
          </p>
        </div>
      </div>
      {(actions.length || canReorder) ? <div className="mt-4 hidden flex-wrap gap-2 md:flex">{buttons}</div> : null}
      {dialogs}
    </section>
  );
}
