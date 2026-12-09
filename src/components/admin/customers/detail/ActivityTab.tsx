"use client";

import { useTranslations } from "next-intl";
import { History, Mail, User, UserCog } from "lucide-react";
import { EmptyState, ErrorState, ListSkeleton, StatusPill, type PillTone } from "@/components/admin/common";
import type { AdminActivityItem } from "@/lib/cms/customers/types";
import { cn } from "@/lib/utils";
import { cardClass, useCustomerSection, useFormatters } from "../shared";

const ICON: Record<AdminActivityItem["source"], React.ComponentType<{ className?: string }>> = {
  customer: User,
  staff: UserCog,
  email: Mail,
};
const TONE: Record<AdminActivityItem["source"], PillTone> = { customer: "info", staff: "brand", email: "neutral" };

/** Merged timeline: customer audit log, CMS audit log and e-mails sent (template + status only). */
export function ActivityTab({ companyId }: { companyId: string }) {
  const t = useTranslations("admin.customers.detail.activity");
  const { dateTime } = useFormatters();
  const section = useCustomerSection<{ items: AdminActivityItem[] }>(`/api/cms/customers/${companyId}/activity`);

  if (section.loading) return <ListSkeleton rows={4} />;
  if (section.error || !section.data) return <ErrorState message={section.error ?? undefined} onRetry={section.reload} />;
  if (section.data.items.length === 0) return <EmptyState icon={History} title={t("empty")} />;

  return (
    <section className={`${cardClass} p-5`}>
      <ol className="relative space-y-4 border-l border-border/60 pl-5">
        {section.data.items.map((item) => {
          const Icon = ICON[item.source];
          return (
            <li key={item.id} className="relative text-sm">
              <span className={cn("absolute -left-[1.55rem] top-0.5 flex size-5 items-center justify-center rounded-full bg-white ring-1 ring-border/70")}>
                <Icon className="size-3 text-oboya-blue-dark/70" />
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill tone={TONE[item.source]} size="xs">{t(`source.${item.source}`)}</StatusPill>
                <code className="rounded bg-oboya-soft-white px-1.5 py-0.5 font-mono text-xs text-oboya-blue-dark">{item.action}</code>
                {item.actorLabel ? <span className="text-oboya-blue-dark">{item.actorLabel}</span> : item.source !== "email" ? <span className="text-muted-foreground">{t("system")}</span> : null}
                <time dateTime={item.createdAt} className="ml-auto text-xs text-muted-foreground">{dateTime(item.createdAt)}</time>
              </div>
              {item.details ? <p className="mt-1 text-xs text-muted-foreground">{item.details}</p> : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
