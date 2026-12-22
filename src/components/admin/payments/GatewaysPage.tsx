"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/layout/AdminPageHeader";
import { Can } from "@/components/admin/permissions/Can";
import { usePermission } from "@/contexts/AdminContext";
import { AccessDenied } from "@/components/admin/permissions/AccessDenied";
import { GatewayAccountCard } from "./GatewayAccountCard";
import { SkuRoutesTable } from "./SkuRoutesTable";
import type { GatewayAccount, SkuRoute } from "./types";

export function GatewaysPage() {
  const t = useTranslations("admin.payments");
  const canView = usePermission("payments", "view");
  const [accounts, setAccounts] = useState<GatewayAccount[]>([]);
  const [routes, setRoutes] = useState<SkuRoute[]>([]);

  const [ops, setOps] = useState<{ deadOutbox: number; invalidWebhooks: number; staffActionOrders: number } | null>(null);

  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    if (!canView) return;
    Promise.all([
      fetch("/api/cms/payments/gateways", { cache: "no-store" }),
      fetch("/api/cms/payments/routes", { cache: "no-store" }),
    ])
      .then(async ([g, r]) => {
        if (!g.ok || !r.ok) throw new Error("load");
        setAccounts(((await g.json()) as { accounts: GatewayAccount[] }).accounts);
        setRoutes(((await r.json()) as { routes: SkuRoute[] }).routes);
      })
      .catch(() => toast.error(t("errors.loadFailed")));
  }, [tick, t, canView]);

  useEffect(() => {
    if (!canView) return;
    fetch("/api/cms/payments/ops", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setOps(d))
      .catch(() => setOps(null));
  }, [tick, canView]);

  const groups = (["mercadopago", "stripe"] as const)
    .map((gateway) => ({ gateway, items: accounts.filter((a) => a.gateway === gateway) }))
    .filter((g) => g.items.length > 0);

  return (
    <Can module="payments" action="view" fallback={<AccessDenied />}>
      <AdminPageHeader title={t("title")} description={t("description")} />
      {ops ? (
        <dl className="mb-6 grid gap-3 sm:grid-cols-3">
          {([
            ["deadOutbox", ops.deadOutbox, null],
            ["invalidWebhooks", ops.invalidWebhooks, null],
            ["staffActionOrders", ops.staffActionOrders, "/admin/orders?status=action"],
          ] as const).map(([key, value, href]) => (
            <div key={key} className={`rounded-lg border px-3 py-2 ${value > 0 ? "border-oboya-orange/50 bg-oboya-orange/10" : "border-border/70 bg-white"}`}>
              <dt className="text-xs text-muted-foreground">{t(`ops.${key}`)}</dt>
              <dd className="font-display text-xl font-semibold text-oboya-blue-dark">
                {href && value > 0 ? <Link href={href} className="underline">{value}</Link> : value}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      <div className="grid gap-8">
        {groups.map(({ gateway, items }) => (
          <section key={gateway} className="grid gap-3">
            <h2 className="font-display text-lg font-semibold text-oboya-blue-dark">{t(`groups.${gateway}`)}</h2>
            <div className="grid gap-4 lg:grid-cols-2">
              {items.map((account) => (
                <GatewayAccountCard key={account.id} account={account} onChanged={load} />
              ))}
            </div>
          </section>
        ))}
        <SkuRoutesTable accounts={accounts} routes={routes} onChanged={load} />
      </div>
    </Can>
  );
}
