"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { MessageSquare, Send } from "lucide-react";
import { toast } from "sonner";
import { Can } from "@/components/admin/permissions/Can";
import { EmptyState, ErrorState, FilterTabs, ListSkeleton } from "@/components/admin/common";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { AdminCustomerMessage } from "@/lib/cms/customers/types";
import { cn } from "@/lib/utils";
import { apiJson, cardClass, useCustomerSection, useFormatters } from "../shared";

type Props = { companyId: string; onRead: () => void };

export function MessagesTab({ companyId, onRead }: Props) {
  const t = useTranslations("admin.customers.detail.messages");
  const tCommon = useTranslations("admin.common");
  const { dateTime } = useFormatters();
  const section = useCustomerSection<{ messages: AdminCustomerMessage[] }>(`/api/cms/customers/${companyId}/messages`);
  const [thread, setThread] = useState<string>("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);

  const loaded = section.data?.messages;
  const messages = useMemo(() => loaded ?? [], [loaded]);
  const threads = useMemo(() => {
    const map = new Map<string, { orderId: string; reference: string; unread: number }>();
    for (const m of messages) {
      const entry = map.get(m.orderId) ?? { orderId: m.orderId, reference: m.orderReference, unread: 0 };
      if (m.authorType === "customer" && !m.readByStaffAt) entry.unread += 1;
      map.set(m.orderId, entry);
    }
    return [...map.values()];
  }, [messages]);

  const visible = useMemo(
    () => [...messages].filter((m) => !thread || m.orderId === thread).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1)),
    [messages, thread]
  );

  const send = async () => {
    if (!thread || !body.trim()) return;
    setSending(true);
    try {
      const data = await apiJson<{ message: AdminCustomerMessage }>(`/api/cms/customers/${companyId}/messages`, {
        method: "POST",
        body: JSON.stringify({ orderId: thread, body: body.trim() }),
      });
      section.setData((prev) => ({
        messages: [data.message, ...(prev?.messages ?? [])].map((m) =>
          m.orderId === thread && m.authorType === "customer" && !m.readByStaffAt ? { ...m, readByStaffAt: data.message.createdAt } : m
        ),
      }));
      setBody("");
      toast.success(t("sent"));
      onRead();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("sendFailed"));
    } finally {
      setSending(false);
    }
  };

  const markRead = async (orderId: string) => {
    try {
      await apiJson(`/api/cms/customers/${companyId}/messages`, { method: "PATCH", body: JSON.stringify({ orderId }) });
      const now = new Date().toISOString();
      section.setData((prev) => ({
        messages: (prev?.messages ?? []).map((m) => (m.orderId === orderId && m.authorType === "customer" && !m.readByStaffAt ? { ...m, readByStaffAt: now } : m)),
      }));
      onRead();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tCommon("updateFailed"));
    }
  };

  if (section.loading) return <ListSkeleton rows={3} />;
  if (section.error || !section.data) return <ErrorState message={section.error ?? undefined} onRetry={section.reload} />;
  if (messages.length === 0) return <EmptyState icon={MessageSquare} title={t("empty")} />;

  const currentThread = threads.find((th) => th.orderId === thread);

  return (
    <div className={`${cardClass} flex flex-col`}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 p-3">
        <FilterTabs
          value={thread}
          onChange={setThread}
          options={[
            { value: "", label: t("allThreads") },
            ...threads.map((th) => ({ value: th.orderId, label: th.reference, count: th.unread || undefined })),
          ]}
        />
        {currentThread && currentThread.unread > 0 ? (
          <Can module="customers" action="edit">
            <Button variant="ghost" size="sm" className="h-8 rounded-full text-xs" onClick={() => void markRead(currentThread.orderId)}>
              {t("markRead")}
            </Button>
          </Can>
        ) : null}
      </div>

      <ol className="max-h-[55dvh] space-y-3 overflow-y-auto p-4" aria-live="polite">
        {visible.map((m) => {
          const staff = m.authorType === "staff";
          const unread = !staff && !m.readByStaffAt;
          return (
            <li key={m.id} className={cn("flex", staff ? "justify-end" : "justify-start")}>
              <div className={cn("max-w-[85%] rounded-2xl px-4 py-2.5 text-sm shadow-sm sm:max-w-[70%]", staff ? "rounded-br-md bg-oboya-blue text-white" : "rounded-bl-md bg-oboya-soft-white text-oboya-blue-dark", unread && "ring-2 ring-oboya-orange/50")}>
                <p className={cn("mb-1 flex flex-wrap items-center gap-2 text-[11px]", staff ? "text-white/80" : "text-muted-foreground")}>
                  <span className="font-semibold">{m.authorLabel ?? (staff ? t("staff") : t("customer"))}</span>
                  {!thread ? <span className="font-mono">{m.orderReference}</span> : null}
                  <span>{dateTime(m.createdAt)}</span>
                  {unread ? <span className="rounded-full bg-oboya-orange px-1.5 text-[10px] font-semibold text-white">{t("unread")}</span> : null}
                </p>
                <p className="whitespace-pre-wrap break-words">{m.body}</p>
              </div>
            </li>
          );
        })}
      </ol>

      <Can module="customers" action="edit">
        <form
          className="flex flex-col gap-2 border-t border-border/60 p-3 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <Textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={5000}
            rows={2}
            placeholder={thread ? t("placeholder") : t("thread", { reference: "…" })}
            disabled={!thread}
            className="min-h-11 flex-1 resize-y bg-white text-sm"
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void send();
            }}
          />
          <Button type="submit" disabled={!thread || !body.trim() || sending} className="h-11 gap-1.5 rounded-full bg-oboya-green hover:bg-oboya-green/90 sm:h-10">
            <Send className="size-4" /> {sending ? tCommon("saving") : t("send")}
          </Button>
        </form>
      </Can>
    </div>
  );
}
