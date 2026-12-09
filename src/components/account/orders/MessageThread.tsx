"use client";

import { Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { useAccountFormat } from "@/components/account/use-account-format";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { OrderMessage } from "@/lib/account/types";
import { cn } from "@/lib/utils";

type Props = {
  orderId: string;
  messages: OrderMessage[];
  canWrite: boolean;
  closed: boolean;
  onPosted: (message: OrderMessage) => void;
  onRead: () => void;
};

const MAX = 5000;

/** Conversation with the sales team. Marks staff messages read on mount; new messages are announced via aria-live. */
export function MessageThread({ orderId, messages, canWrite, closed, onPosted, onRead }: Props) {
  const t = useTranslations("account.order.messages");
  const tErr = useTranslations("account.order.errors");
  const { date } = useAccountFormat();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState("");
  const listRef = useRef<HTMLOListElement>(null);
  const fieldId = useId();
  const unread = messages.filter((m) => m.authorType === "staff" && !m.readByCustomerAt).length;

  useEffect(() => {
    if (unread === 0) return;
    const ctrl = new AbortController();
    fetch(`/api/account/orders/${orderId}/messages`, { method: "PATCH", credentials: "same-origin", signal: ctrl.signal })
      .then((r) => r.ok && onRead())
      .catch(() => undefined);
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId, unread]);

  async function send() {
    const text = body.trim();
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/account/orders/${orderId}/messages`, {
        method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ body: text }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const code = typeof json.error === "string" ? json.error : "generic";
        setError(tErr.has(code) ? tErr(code) : tErr("generic"));
        return;
      }
      onPosted(json.message as OrderMessage);
      setBody("");
      setLive(t("sent"));
      requestAnimationFrame(() => listRef.current?.lastElementChild?.scrollIntoView({ block: "nearest" }));
    } catch {
      setError(tErr("generic"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="order-messages-title" className="rounded-2xl border border-border/60 bg-white p-4 shadow-[var(--shadow-card)] sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 id="order-messages-title" className="text-base font-semibold text-oboya-blue-dark">{t("title")}</h2>
        {unread > 0 ? <span className="rounded-full bg-oboya-orange/10 px-2 py-0.5 text-xs font-semibold text-oboya-orange">{t("newCount", { count: unread })}</span> : null}
      </div>
      <p className="sr-only" aria-live="polite">{live}</p>
      {messages.length === 0 ? (
        <p className="mt-3 text-sm text-oboya-blue-dark/70">{t("empty")}</p>
      ) : (
        <ol ref={listRef} className="mt-4 flex max-h-[50dvh] flex-col gap-3 overflow-y-auto overscroll-contain pr-1" aria-live="polite" aria-relevant="additions">
          {messages.map((m) => {
            const mine = m.authorType === "customer";
            return (
              <li key={m.id} className={cn("flex", mine ? "justify-end" : "justify-start")}>
                <div className={cn("max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm", mine ? "rounded-br-md bg-oboya-blue text-white" : "rounded-bl-md bg-oboya-soft-white text-oboya-blue-dark")}>
                  <p className={cn("text-[11px] font-semibold", mine ? "text-white/80" : "text-oboya-blue-dark/60")}>
                    {mine ? m.authorLabel ?? t("you") : m.authorLabel ?? t("team")} · <time dateTime={m.createdAt}>{date(m.createdAt, "long")}</time>
                  </p>
                  <p className="mt-1 break-words whitespace-pre-wrap">{m.body}</p>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {closed ? (
        <p className="mt-4 text-sm text-oboya-blue-dark/60">{t("closed")}</p>
      ) : !canWrite ? (
        <p className="mt-4 text-sm text-oboya-blue-dark/60">{t("readOnly")}</p>
      ) : (
        <form
          className="mt-4 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <label htmlFor={fieldId} className="sr-only">{t("placeholder")}</label>
          <Textarea
            id={fieldId}
            value={body}
            onChange={(e) => setBody(e.target.value.slice(0, MAX))}
            placeholder={t("placeholder")}
            rows={3}
            maxLength={MAX}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${fieldId}-err` : undefined}
            className="min-h-[5.5rem] resize-y bg-white text-sm"
          />
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-oboya-blue-dark/50" aria-hidden>{t("limit", { count: body.length })}</span>
            <Button type="submit" disabled={busy || !body.trim()} className="h-11 rounded-full bg-oboya-blue px-5 text-white hover:bg-oboya-blue-dark">
              <Send className="size-4" aria-hidden />
              {busy ? t("sending") : t("send")}
            </Button>
          </div>
          {error ? <p id={`${fieldId}-err`} role="alert" className="text-sm text-oboya-orange">{error}</p> : null}
        </form>
      )}
    </section>
  );
}
