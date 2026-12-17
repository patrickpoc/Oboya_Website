"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Ban, CheckCircle2, CircleDashed } from "lucide-react";
import { StatusPill, type PillTone } from "@/components/admin/common";
import type { OrderStatus } from "@/lib/account/types";
import type { AdminCustomerRow } from "@/lib/cms/customers/types";

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
  }
}

/** fetch + JSON with a readable error; never caches admin data. */
export async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    cache: "no-store",
    ...init,
    headers: { ...(init?.body ? { "Content-Type": "application/json" } : {}), ...(init?.headers ?? {}) },
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new ApiError(data.error || `Request failed (${res.status})`, res.status);
  return data;
}

/** Lazy per-tab loader: fetches on first use and exposes reload/setData for optimistic updates. */
export function useCustomerSection<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(Boolean(url));
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on url change; loading flag is set before awaiting the API
    setLoading(true);
    setError(null);
    apiJson<T>(url, { signal: controller.signal })
      .then((next) => setData(next))
      .catch((err: unknown) => {
        if ((err as { name?: string }).name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Request failed");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [url, tick]);

  return { data, setData, loading, error, reload };
}

export function useFormatters() {
  const locale = useLocale();
  const date = useCallback(
    (value: string | null | undefined, opts: Intl.DateTimeFormatOptions = { dateStyle: "medium" }) =>
      value ? new Intl.DateTimeFormat(locale, opts).format(new Date(value)) : "—",
    [locale]
  );
  const dateTime = useCallback(
    (value: string | null | undefined) =>
      value ? new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) : "—",
    [locale]
  );
  const relative = useCallback(
    (value: string | null | undefined) => {
      if (!value) return "—";
      const diff = (new Date(value).getTime() - Date.now()) / 1000;
      const abs = Math.abs(diff);
      const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
      if (abs < 60) return rtf.format(Math.round(diff), "second");
      if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
      if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
      if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), "day");
      if (abs < 86400 * 365) return rtf.format(Math.round(diff / (86400 * 30)), "month");
      return rtf.format(Math.round(diff / (86400 * 365)), "year");
    },
    [locale]
  );
  return { date, dateTime, relative };
}

/** Status pill combining account status and profile completeness, as in the list wireframe. */
export function CustomerStatusPill({ row, size }: { row: Pick<AdminCustomerRow, "status" | "complete">; size?: "xs" | "sm" }) {
  const t = useTranslations("admin.customers.status");
  if (row.status === "blocked") {
    return (
      <StatusPill tone="danger" size={size}>
        <Ban className="size-3" /> {t("blocked")}
      </StatusPill>
    );
  }
  if (!row.complete) {
    return (
      <StatusPill tone="warning" size={size}>
        <CircleDashed className="size-3" /> {t("incomplete")}
      </StatusPill>
    );
  }
  return (
    <StatusPill tone="success" size={size}>
      <CheckCircle2 className="size-3" /> {t("active")}
    </StatusPill>
  );
}

const ORDER_TONE: Record<OrderStatus, PillTone> = {
  submitted: "brand",
  awaiting_payment: "warning",
  paid: "success",
  under_review: "info",
  quoted: "highlight",
  revision_requested: "warning",
  accepted: "success",
  in_production: "success",
  shipped: "success",
  delivered: "success",
  declined: "danger",
  expired: "muted",
  cancelled: "muted",
  closed: "neutral",
};

export function OrderStatusPill({ status }: { status: OrderStatus }) {
  const t = useTranslations("admin.customers.detail.orders.status_");
  return <StatusPill tone={ORDER_TONE[status] ?? "neutral"}>{t(status)}</StatusPill>;
}

export function MemberRolePill({ role }: { role: string }) {
  const t = useTranslations("admin.customers.detail.team.roles");
  const tone: PillTone = role === "owner" ? "brand" : role === "admin" ? "info" : "neutral";
  return <StatusPill tone={tone}>{t(role as "owner")}</StatusPill>;
}

/** Keeps a ref to the latest value for use inside global key handlers. */
export function useLatest<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  });
  return ref;
}

export const inputClass =
  "h-9 w-full rounded-lg border border-input bg-white px-2.5 text-sm text-oboya-blue-dark focus:border-oboya-blue focus:outline-none";
export const selectClass = "h-8 rounded-md border border-border/70 bg-white px-2 text-xs text-oboya-blue-dark";
export const cardClass = "rounded-2xl border border-border/60 bg-white shadow-[var(--shadow-card)]";
