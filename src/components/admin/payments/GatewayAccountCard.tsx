"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { useAdmin, usePermission } from "@/contexts/AdminContext";
import { sendJson, type GatewayAccount } from "./types";

const TYPES = ["credit_card", "debit_card", "ticket", "bank_transfer"] as const;
const num = (v: unknown, fallback: number) => (typeof v === "number" ? v : fallback);

export function GatewayAccountCard({ account, onChanged }: { account: GatewayAccount; onChanged: () => void | Promise<void> }) {
  const t = useTranslations("admin.payments");
  const canEdit = usePermission("payments", "edit");
  const isSuper = useAdmin().user.role === "super_admin";
  const s = account.settings;
  const [descriptor, setDescriptor] = useState(account.statementDescriptor);
  const [legal, setLegal] = useState(account.legalEntityName);
  const [taxId, setTaxId] = useState(account.taxId);
  const [installments, setInstallments] = useState(String(num(s.installments_max, 12)));
  const [boletoDays, setBoletoDays] = useState(String(num(s.boleto_expiration_days, 3)));
  const [pixMinutes, setPixMinutes] = useState(String(num(s.pix_expiration_minutes, 30)));
  const [excluded, setExcluded] = useState<string[]>(Array.isArray(s.excluded_payment_types) ? (s.excluded_payment_types as string[]) : []);
  const [busy, setBusy] = useState(false);
  const [confirmEnv, setConfirmEnv] = useState<"test" | "live" | null>(null);
  const [health, setHealth] = useState<{ ok: boolean; error: string | null } | null>(
    account.lastHealthOk === null ? null : { ok: account.lastHealthOk, error: account.lastHealthError }
  );
  const isTest = account.environment !== "live";
  const isMp = account.gateway === "mercadopago";
  // Going live, or enabling a live account, is Super Admin only (also enforced by the API).
  const liveLocked = !isSuper && !account.enabled && !isTest;

  const patch = async (body: Record<string, unknown>, successMessage?: string) => {
    setBusy(true);
    const res = await sendJson(`/api/cms/payments/gateways/${account.id}`, "PATCH", body);
    setBusy(false);
    if (!res.ok) {
      toast.error(res.data.error === "default_must_move" ? t("errors.defaultMustMove") : t("errors.saveFailed"));
      return;
    }
    if (successMessage) toast.success(successMessage);
    await onChanged();
  };

  const save = () =>
    patch({
      statement_descriptor: descriptor, legal_entity_name: legal, tax_id: taxId,
      settings: isMp ? {
        installments_max: Number(installments), boleto_expiration_days: Number(boletoDays),
        pix_expiration_minutes: Number(pixMinutes), excluded_payment_types: excluded,
      } : {},
    }, t("card.saved"));

  const runHealth = async () => {
    setBusy(true);
    const res = await sendJson(`/api/cms/payments/gateways/${account.id}/health`, "POST");
    setBusy(false);
    if (!res.ok) { toast.error(t("errors.healthFailed")); return; }
    setHealth({ ok: res.data.healthy === true, error: (res.data.error as string | null) ?? null });
    await onChanged();
  };

  const copy = async () => {
    if (!account.webhookUrl) return;
    await navigator.clipboard.writeText(account.webhookUrl);
    toast.success(t("card.copied"));
  };

  const toggleType = (type: string) =>
    setExcluded((cur) => (cur.includes(type) ? cur.filter((x) => x !== type) : [...cur, type]));
  const label = "text-xs font-medium text-oboya-blue";

  return (
    <article className={`grid gap-4 rounded-xl border bg-white p-4 ${account.enabled ? "border-oboya-green/50" : "border-border/70"}`}>
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-display text-base font-semibold text-oboya-blue-dark">
            {t(`countries.${account.countryCode}`)} <span className="text-sm font-normal text-muted-foreground">({account.slug} · {account.currency})</span>
          </h3>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <Badge className={account.environment === "live" ? "bg-oboya-orange text-white" : "bg-oboya-blue-light/20 text-oboya-blue"}>
              {t(`card.${account.environment}`)}
            </Badge>
            {account.isDefault ? <Badge className="bg-oboya-blue text-white">{t("card.default")}</Badge> : null}
            {account.isMixedCartAccount ? <Badge className="bg-oboya-yellow-light text-oboya-blue-dark">{t("card.mixedCart")}</Badge> : null}
            <Badge className={account.credentials.configured ? "bg-oboya-green/15 text-oboya-green" : "bg-oboya-orange/15 text-oboya-orange"}>
              {t("card.credentials")}: {t(account.credentials.configured ? "card.configured" : "card.missing")}
            </Badge>
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm text-oboya-blue-dark">
          {t("card.enabled")}
          <Switch checked={account.enabled} disabled={!canEdit || busy || liveLocked} onCheckedChange={(v) => canEdit && !busy && !liveLocked && void patch({ enabled: v })} />
        </label>
      </header>

      <div className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 ${isTest ? "border-oboya-blue-light/40 bg-oboya-blue-light/10" : "border-oboya-orange/40 bg-oboya-orange/10"}`}>
        <label className="flex items-center gap-2 text-sm font-medium text-oboya-blue-dark">
          <Switch checked={isTest} disabled={!canEdit || busy || (!isSuper && isTest)} onCheckedChange={(v) => canEdit && !busy && setConfirmEnv(v ? "test" : "live")} />
          {t("card.modeTest")}
        </label>
        {!isSuper && (isTest || liveLocked) ? <span className="text-xs text-muted-foreground">{t("card.liveSuperAdminOnly")}</span> : null}
      </div>
      {isTest ? <p role="status" className="rounded-md bg-oboya-yellow-light px-3 py-2 text-xs font-medium text-oboya-blue-dark">{t("card.testBanner")}</p> : null}
      <Dialog open={confirmEnv !== null} onOpenChange={(o) => { if (!o) setConfirmEnv(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{confirmEnv === "live" ? t("card.confirmLiveTitle") : t("card.confirmTestTitle")}</DialogTitle>
            <DialogDescription>{confirmEnv === "live" ? t("card.confirmLiveBody") : t("card.confirmTestBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmEnv(null)}>{t("card.cancel")}</Button>
            <Button type="button" disabled={busy} onClick={() => { const env = confirmEnv; setConfirmEnv(null); if (env) void patch({ environment: env }); }}>
              {confirmEnv === "live" ? t("card.confirmLiveAction") : t("card.confirmTestAction")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <dl className="grid gap-1 text-xs text-muted-foreground">
        <div>{t("card.accessToken")}: {t(account.credentials.accessToken ? "card.configured" : "card.missing")} · {t("card.webhookSecret")}: {t(account.credentials.webhookSecret ? "card.configured" : "card.missing")}</div>
        <div>
          {t("card.lastWebhook")}: {account.lastWebhookAt ? `${new Date(account.lastWebhookAt).toLocaleString()}${account.lastWebhookType ? ` (${account.lastWebhookType})` : ""}` : t("card.never")}
        </div>
      </dl>

      <div className="grid gap-1">
        <span className={label}>{t("card.webhookUrl")}</span>
        {account.webhookUrl ? (
          <div className="flex gap-2">
            <Input readOnly value={account.webhookUrl} className="font-mono text-xs" />
            <Button type="button" variant="outline" size="sm" onClick={copy}>{t("card.copy")}</Button>
          </div>
        ) : (
          <p className="text-xs text-oboya-orange">{t("card.webhookUrlUnavailable")}</p>
        )}
      </div>

      <div className="grid gap-1">
        <span className={label}>{t("card.methods")}</span>
        {account.supportedMethods.length ? (
          <div className="flex flex-wrap gap-1">
            {account.supportedMethods.map((m) => (
              <span key={m.id} className="rounded-full bg-oboya-soft-white px-2 py-0.5 text-xs text-oboya-blue-dark">{m.name}</span>
            ))}
          </div>
        ) : <p className="text-xs text-muted-foreground">{t("card.noMethods")}</p>}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1"><span className={label}>{t("card.legalEntity")}</span>
          <Input value={legal} onChange={(e) => setLegal(e.target.value)} disabled={!canEdit} maxLength={200} /></label>
        <label className="grid gap-1"><span className={label}>{t("card.taxId")}</span>
          <Input value={taxId} onChange={(e) => setTaxId(e.target.value)} disabled={!canEdit} maxLength={40} /></label>
        <label className="grid gap-1"><span className={label}>{t("card.descriptor")}</span>
          <Input value={descriptor} onChange={(e) => setDescriptor(e.target.value)} disabled={!canEdit} maxLength={13} />
          <span className="text-[11px] text-muted-foreground">{t("card.descriptorHint")}</span></label>
        {isMp ? (
          <>
            <label className="grid gap-1"><span className={label}>{t("card.installments")}</span>
              <Input type="number" min={1} max={12} value={installments} onChange={(e) => setInstallments(e.target.value)} disabled={!canEdit} /></label>
            <label className="grid gap-1"><span className={label}>{t("card.boletoDays")}</span>
              <Input type="number" min={1} max={30} value={boletoDays} onChange={(e) => setBoletoDays(e.target.value)} disabled={!canEdit} /></label>
            <label className="grid gap-1"><span className={label}>{t("card.pixMinutes")}</span>
              <Input type="number" min={1} max={1440} value={pixMinutes} onChange={(e) => setPixMinutes(e.target.value)} disabled={!canEdit} /></label>
          </>
        ) : null}
      </div>

      {isMp ? (
        <fieldset className="grid gap-1">
          <legend className={label}>{t("card.excludedTypes")}</legend>
          <div className="flex flex-wrap gap-3">
            {TYPES.map((type) => (
              <label key={type} className="flex items-center gap-1.5 text-sm text-oboya-blue-dark">
                <input type="checkbox" checked={excluded.includes(type)} onChange={() => toggleType(type)} disabled={!canEdit} />
                {t(`card.types.${type}`)}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      {canEdit ? (
        <div className="flex flex-wrap gap-2">
          {!account.isDefault ? <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void patch({ is_default: true })} title={t("card.defaultHint")}>{t("card.makeDefault")}</Button> : null}
          {!account.isMixedCartAccount ? <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void patch({ is_mixed_cart_account: true })} title={t("card.mixedCartHint")}>{t("card.makeMixedCart")}</Button> : null}
          {isMp ? <Button type="button" variant="outline" size="sm" disabled={busy} onClick={runHealth}>{busy ? t("card.checking") : t("card.healthCheck")}</Button> : null}
          <Button type="button" size="sm" disabled={busy} onClick={save}>{t("card.save")}</Button>
        </div>
      ) : null}
      {health ? (
        <p role="status" className={`text-xs ${health.ok ? "text-oboya-green" : "text-oboya-orange"}`}>
          {health.ok ? t("card.healthOk") : t("card.healthFailed", { error: health.error ?? "" })}
          {account.lastHealthAt ? ` · ${new Date(account.lastHealthAt).toLocaleString()}` : ""}
        </p>
      ) : null}
    </article>
  );
}
