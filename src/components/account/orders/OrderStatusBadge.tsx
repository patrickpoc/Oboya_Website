import {
  AlertCircle, CheckCircle2, CircleDashed, Clock, FileText, PackageCheck, RefreshCw, Truck, XCircle, Factory, Archive, Wallet, BadgeCheck,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { ComponentType } from "react";
import type { OrderStatus } from "@/lib/account/types";
import { cn } from "@/lib/utils";

const STYLE: Record<OrderStatus, { icon: ComponentType<{ className?: string }>; className: string }> = {
  submitted: { icon: Clock, className: "bg-oboya-blue/10 text-oboya-blue" },
  under_review: { icon: CircleDashed, className: "bg-oboya-blue-light/15 text-oboya-blue" },
  quoted: { icon: FileText, className: "bg-oboya-orange/15 text-oboya-orange" },
  revision_requested: { icon: RefreshCw, className: "bg-oboya-yellow-light/40 text-oboya-yellow-dark" },
  accepted: { icon: CheckCircle2, className: "bg-oboya-green/15 text-oboya-green" },
  declined: { icon: XCircle, className: "bg-oboya-blue-dark/10 text-oboya-blue-dark" },
  expired: { icon: AlertCircle, className: "bg-oboya-blue-dark/10 text-oboya-blue-dark" },
  cancelled: { icon: XCircle, className: "bg-oboya-blue-dark/10 text-oboya-blue-dark" },
  in_production: { icon: Factory, className: "bg-oboya-green/15 text-oboya-green" },
  shipped: { icon: Truck, className: "bg-oboya-green/15 text-oboya-green" },
  delivered: { icon: PackageCheck, className: "bg-oboya-green/15 text-oboya-green" },
  awaiting_payment: { icon: Wallet, className: "bg-oboya-orange/15 text-oboya-orange" },
  paid: { icon: BadgeCheck, className: "bg-oboya-green/15 text-oboya-green" },
  closed: { icon: Archive, className: "bg-oboya-blue-dark/10 text-oboya-blue-dark" },
};

/** Status pill with icon + text (never colour alone). Works in server and client trees. */
export function OrderStatusBadge({ status, className }: { status: OrderStatus; className?: string }) {
  const t = useTranslations("account.status");
  const { icon: Icon, className: tone } = STYLE[status] ?? STYLE.closed;
  return (
    <span className={cn("inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold whitespace-nowrap", tone, className)}>
      <Icon className="size-3.5" aria-hidden />
      {t(status)}
    </span>
  );
}
