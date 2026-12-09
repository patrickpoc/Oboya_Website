"use client";

import { useTranslations } from "next-intl";
import { AlertTriangle, Ban, CheckCircle2, CircleDashed, MessageSquare } from "lucide-react";
import type { AdminCustomerDetail } from "@/lib/cms/customers/types";
import { cn } from "@/lib/utils";

type Item = AdminCustomerDetail["needsAction"][number];

const ICON: Record<Item["kind"], React.ComponentType<{ className?: string }>> = {
  blocked: Ban,
  incomplete: CircleDashed,
  staffAction: AlertTriangle,
  unreadMessages: MessageSquare,
};
const TONE: Record<Item["kind"], string> = {
  blocked: "border-oboya-orange/40 bg-oboya-orange/5 text-oboya-orange",
  incomplete: "border-oboya-yellow-dark/40 bg-oboya-yellow-light/20 text-oboya-blue-dark",
  staffAction: "border-oboya-blue-light/40 bg-oboya-blue-light/10 text-oboya-blue-dark",
  unreadMessages: "border-oboya-blue/30 bg-oboya-blue/5 text-oboya-blue-dark",
};

/** "Needs action" strip shared by the preview sheet and the overview tab. */
export function NeedsActionList({ items, onSelect }: { items: Item[]; onSelect?: (kind: Item["kind"]) => void }) {
  const t = useTranslations("admin.customers.detail.needsAction");
  if (items.length === 0) {
    return (
      <p className="flex items-center gap-2 rounded-lg border border-oboya-green/30 bg-oboya-green/5 px-3 py-2 text-sm text-oboya-blue-dark">
        <CheckCircle2 className="size-4 text-oboya-green" /> {t("none")}
      </p>
    );
  }
  return (
    <ul className="space-y-2">
      {items.map((item) => {
        const Icon = ICON[item.kind];
        const label = t(item.kind, { count: item.count ?? 0 });
        const content = (
          <>
            <Icon className="size-4 shrink-0" />
            <span>{label}</span>
          </>
        );
        return (
          <li key={item.kind}>
            {onSelect ? (
              <button
                type="button"
                onClick={() => onSelect(item.kind)}
                className={cn("flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm hover:brightness-95", TONE[item.kind])}
              >
                {content}
              </button>
            ) : (
              <p className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 text-sm", TONE[item.kind])}>{content}</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
