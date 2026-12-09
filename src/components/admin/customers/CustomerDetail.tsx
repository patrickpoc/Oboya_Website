"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowLeft, Ban, MessageSquare, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { AccessDenied } from "@/components/admin/permissions/AccessDenied";
import { Can } from "@/components/admin/permissions/Can";
import { EmptyState, EntityAvatar, ErrorState, FormSkeleton, StatusPill, useUrlFilters } from "@/components/admin/common";
import { useAdminDocumentTitle } from "@/lib/cms/admin-document-title";
import { Button, buttonVariants } from "@/components/ui/button";
import { CountryFlag } from "@/components/ui/country-flag";
import type { AdminCustomerDetail } from "@/lib/cms/customers/types";
import { cn } from "@/lib/utils";
import { CustomerStatusPill, apiJson, useCustomerSection, useFormatters } from "./shared";
import { OverviewTab } from "./detail/OverviewTab";
import { CompanyTab } from "./detail/CompanyTab";
import { TeamTab } from "./detail/TeamTab";
import { AddressesTab } from "./detail/AddressesTab";
import { OrdersTab } from "./detail/OrdersTab";
import { QuoteHistoryTab } from "./detail/QuoteHistoryTab";
import { MessagesTab } from "./detail/MessagesTab";
import { ActivityTab } from "./detail/ActivityTab";
import { NotesTab } from "./detail/NotesTab";

export const DETAIL_TABS = ["overview", "company", "team", "addresses", "orders", "history", "messages", "activity", "notes"] as const;
export type DetailTab = (typeof DETAIL_TABS)[number];

export function CustomerDetail({ id }: { id: string }) {
  const t = useTranslations("admin.customers");
  const tType = useTranslations("admin.customers.type");
  const tCommon = useTranslations("admin.common");
  const { date } = useFormatters();
  const { filters, setFilters } = useUrlFilters({ tab: "overview" });
  const tab: DetailTab = (DETAIL_TABS as readonly string[]).includes(filters.tab) ? (filters.tab as DetailTab) : "overview";
  const setTab = (next: DetailTab) => setFilters({ tab: next });

  const detail = useCustomerSection<{ customer: AdminCustomerDetail }>(`/api/cms/customers/${id}`);
  const customer = detail.data?.customer ?? null;
  const [busy, setBusy] = useState(false);
  useAdminDocumentTitle(customer?.legalName ?? t("title"));

  const toggleBlock = async () => {
    if (!customer) return;
    const action = customer.status === "blocked" ? "unblock" : "block";
    if (action === "block" && !confirm(t("actions.blockConfirm", { name: customer.legalName }))) return;
    setBusy(true);
    try {
      const data = await apiJson<{ customer: AdminCustomerDetail }>(`/api/cms/customers/${id}/status`, {
        method: "POST",
        body: JSON.stringify({ action }),
      });
      detail.setData(data);
      toast.success(t(action === "block" ? "actions.blocked" : "actions.unblocked"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tCommon("updateFailed"));
    } finally {
      setBusy(false);
    }
  };

  if (detail.loading && !customer) return <FormSkeleton sections={1} fields={4} />;
  if (detail.error && !customer) {
    return detail.error.includes("not found") ? (
      <EmptyState title={t("detail.notFound")} action={<BackLink label={t("detail.back")} />} />
    ) : (
      <ErrorState message={detail.error} onRetry={detail.reload} />
    );
  }
  if (!customer) return null;

  const facts = [
    t("detail.quickFacts.members", { count: customer.memberCount }),
    t("detail.quickFacts.openOrders", { count: customer.openOrderCount }),
    customer.lastOrderAt ? t("detail.quickFacts.lastOrder", { date: date(customer.lastOrderAt) }) : t("detail.quickFacts.noOrders"),
    customer.complete ? t("detail.quickFacts.complete") : t("detail.quickFacts.incomplete"),
    customer.ownerName ? t("detail.quickFacts.owner", { name: customer.ownerName }) : t("detail.quickFacts.noOwner"),
  ];

  const badge = (key: DetailTab): number | undefined => {
    if (key === "messages") return customer.needsAction.find((n) => n.kind === "unreadMessages")?.count;
    if (key === "orders") return customer.needsAction.find((n) => n.kind === "staffAction")?.count;
    if (key === "team") return customer.pendingInviteCount || undefined;
    return undefined;
  };

  return (
    <Can module="customers" action="view" fallback={<AccessDenied />}>
      <div className="mb-5 space-y-4">
        <BackLink label={t("detail.back")} />
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <EntityAvatar name={customer.legalName} size="lg" dimmed={customer.status === "blocked"} />
            <div className="min-w-0">
              <h1 className="truncate font-display text-2xl font-semibold text-oboya-blue-dark">{customer.legalName}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <StatusPill tone="neutral">
                  <CountryFlag code={customer.countryCode} className="h-3 w-4 rounded-[2px]" /> {customer.countryCode}
                </StatusPill>
                <StatusPill tone="neutral">{tType(customer.accountType)}</StatusPill>
                <CustomerStatusPill row={customer} />
                {customer.tradeName && customer.tradeName !== customer.legalName ? <span className="truncate">· {customer.tradeName}</span> : null}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" className="h-9 gap-1.5 rounded-full" onClick={() => setTab("messages")}>
              <MessageSquare className="size-4" /> <span className="hidden sm:inline">{t("actions.message")}</span>
            </Button>
            <Can module="customers" action="edit">
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => void toggleBlock()}
                className={cn("h-9 gap-1.5 rounded-full", customer.status === "blocked" ? "text-oboya-green" : "text-oboya-orange hover:text-oboya-orange")}
              >
                {customer.status === "blocked" ? <ShieldCheck className="size-4" /> : <Ban className="size-4" />}
                <span className="hidden sm:inline">{customer.status === "blocked" ? t("actions.unblock") : t("actions.block")}</span>
              </Button>
            </Can>
          </div>
        </div>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {facts.map((fact) => (
            <li key={fact} className="before:mr-4 before:text-border before:content-['·'] first:before:hidden">{fact}</li>
          ))}
        </ul>
      </div>

      <div
        role="tablist"
        aria-orientation="horizontal"
        onKeyDown={(e) => {
          const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
          const edge = e.key === "Home" ? 0 : e.key === "End" ? DETAIL_TABS.length - 1 : null;
          if (!step && edge === null) return;
          e.preventDefault();
          const i = edge ?? (DETAIL_TABS.indexOf(tab) + step + DETAIL_TABS.length) % DETAIL_TABS.length;
          setTab(DETAIL_TABS[i]);
          document.getElementById(`customer-tab-${DETAIL_TABS[i]}`)?.focus();
        }}
        className="-mx-4 mb-5 flex gap-1 overflow-x-auto border-b border-border/60 px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
        {DETAIL_TABS.map((key) => {
          const active = key === tab;
          const count = badge(key);
          return (
            <button
              key={key}
              type="button"
              id={`customer-tab-${key}`}
              role="tab"
              aria-selected={active}
              aria-controls="customer-tabpanel"
              tabIndex={active ? 0 : -1}
              onClick={() => setTab(key)}
              className={cn(
                "inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 text-sm transition-colors",
                active ? "border-oboya-blue font-semibold text-oboya-blue-dark" : "border-transparent text-muted-foreground hover:text-oboya-blue-dark"
              )}
            >
              {t(`detail.tabs.${key}`)}
              {count ? <span className="rounded-full bg-oboya-orange px-1.5 text-[10px] font-semibold leading-4 text-white">{count}</span> : null}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id="customer-tabpanel" aria-labelledby={`customer-tab-${tab}`} className="min-w-0">
        {tab === "overview" ? <OverviewTab customer={customer} onNavigate={setTab} /> : null}
        {tab === "company" ? <CompanyTab customer={customer} onUpdated={(next) => detail.setData({ customer: next })} /> : null}
        {tab === "team" ? <TeamTab companyId={id} /> : null}
        {tab === "addresses" ? <AddressesTab customer={customer} onChanged={detail.reload} /> : null}
        {tab === "orders" ? <OrdersTab companyId={id} /> : null}
        {tab === "history" ? <QuoteHistoryTab companyId={id} /> : null}
        {tab === "messages" ? <MessagesTab companyId={id} onRead={detail.reload} /> : null}
        {tab === "activity" ? <ActivityTab companyId={id} /> : null}
        {tab === "notes" ? <NotesTab companyId={id} /> : null}
      </div>
    </Can>
  );
}

function BackLink({ label }: { label: string }) {
  return (
    <Link href="/admin/customers" className={buttonVariants({ variant: "ghost", size: "sm", className: "-ml-2 h-8 gap-1 rounded-full text-xs text-muted-foreground" })}>
      <ArrowLeft className="size-3.5" /> {label}
    </Link>
  );
}
