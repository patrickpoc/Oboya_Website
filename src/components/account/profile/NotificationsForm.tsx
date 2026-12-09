"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { accountRequest, CARD_CLASS } from "@/components/account/company/api";
import { Switch } from "@/components/ui/switch";
import { Link } from "@/i18n/navigation";

/** Per-category e-mail preferences. Order updates are transactional (always on); marketing lives in Privacy. */
export function NotificationsForm({ notifyMessages, marketingOptIn }: { notifyMessages: boolean; marketingOptIn: boolean }) {
  const t = useTranslations("account.profile");
  const [messages, setMessages] = useState(notifyMessages);
  const [error, setError] = useState(false);

  async function toggle(next: boolean) {
    const prev = messages;
    setMessages(next);
    setError(false);
    const res = await accountRequest("PATCH", "/api/account/profile", { notifyMessages: next });
    if (!res.ok) {
      setMessages(prev);
      setError(true);
    }
  }

  const row = "flex min-h-11 items-start justify-between gap-4";
  return (
    <section id="notifications" className={`${CARD_CLASS} space-y-4`}>
      <div>
        <h2 className="text-base font-semibold text-oboya-blue-dark">{t("notifications.title")}</h2>
        <p className="mt-1 text-sm text-oboya-blue-dark/70">{t("notifications.lead")}</p>
      </div>
      <div className={row}>
        <div>
          <p id="notif-orders" className="text-sm font-medium text-oboya-blue-dark">{t("notifications.orderUpdates")}</p>
          <p className="text-xs text-oboya-blue-dark/60">{t("notifications.orderUpdatesHint")}</p>
        </div>
        <Switch checked aria-labelledby="notif-orders" className="mt-1 pointer-events-none opacity-60" />
      </div>
      <div className={row}>
        <div>
          <p id="notif-messages" className="text-sm font-medium text-oboya-blue-dark">{t("notifications.messages")}</p>
          <p className="text-xs text-oboya-blue-dark/60">{t("notifications.messagesHint")}</p>
        </div>
        <Switch id="notif-messages-switch" aria-labelledby="notif-messages" checked={messages} onCheckedChange={(v) => void toggle(v)} className="mt-1" />
      </div>
      <div className={row}>
        <div>
          <p className="text-sm font-medium text-oboya-blue-dark">{t("notifications.marketing")}</p>
          <p className="text-xs text-oboya-blue-dark/60">
            {t("notifications.marketingHint")} <Link href="/account/profile#privacy" className="underline">{t("notifications.marketingLink")}</Link>
          </p>
        </div>
        <span className="mt-0.5 text-xs font-medium text-oboya-blue-dark/60" >{marketingOptIn ? t("notifications.on") : t("notifications.off")}</span>
      </div>
      {error && <p role="alert" className="text-sm font-medium text-oboya-orange">{t("errors.generic")}</p>}
    </section>
  );
}
