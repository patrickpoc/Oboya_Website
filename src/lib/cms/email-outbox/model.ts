import { EMAIL_TEMPLATES, type OutboxStatus } from "@/lib/email/types";
import { isUuid } from "@/lib/cms/customers/validation";

export const OUTBOX_STATUSES: OutboxStatus[] = ["queued", "sending", "sent", "failed", "cancelled"];
export const BACKLOG_WARN = 200;
export const FAILURES_PER_HOUR_WARN = 5;
const PROVIDER_ERRORS = new Set(["smtp_auth", "smtp_suspended"]);

/** "maria.silva@acme.com" -> "m***@acme.com". */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1) return "***";
  return `${email[0]}***${email.slice(at)}`;
}

export type OutboxListQuery = {
  status?: OutboxStatus; template?: string; from?: string; to?: string; page: number; limit: number;
};

const isDate = (v: string | null) => v !== null && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

export function parseOutboxQuery(params: URLSearchParams): OutboxListQuery {
  const status = params.get("status");
  const template = params.get("template");
  const from = params.get("from");
  const to = params.get("to");
  return {
    status: OUTBOX_STATUSES.find((s) => s === status),
    template: (EMAIL_TEMPLATES as readonly string[]).find((t) => t === template),
    from: isDate(from) ? from! : undefined,
    to: isDate(to) ? to! : undefined,
    page: Math.max(1, Math.min(10_000, Number.parseInt(params.get("page") ?? "", 10) || 1)),
    limit: Math.max(1, Math.min(100, Number.parseInt(params.get("limit") ?? "", 10) || 25)),
  };
}

export type OutboxItemAction = "retry" | "cancel";

export function parseOutboxAction(raw: unknown): { ok: true; action: OutboxItemAction } | { ok: false } {
  const a = (raw as { action?: unknown } | null)?.action;
  return a === "retry" || a === "cancel" ? { ok: true, action: a } : { ok: false };
}

export const parsePause = (raw: unknown): boolean | null => {
  const p = (raw as { paused?: unknown } | null)?.paused;
  return typeof p === "boolean" ? p : null;
};

export { isUuid };

export type OutboxStats = {
  queued: number; sent24h: number; failed24h: number; sentLastHour: number; failedLastHour: number;
  oldestQueuedAt: string | null; providerErrors24h: number; hourlyBudget: number; paused: boolean;
};

export type OutboxWarning = { code: "backlog" | "failures" | "provider"; level: "warning" | "critical" };

export function computeWarnings(s: OutboxStats): OutboxWarning[] {
  const out: OutboxWarning[] = [];
  if (s.providerErrors24h > 0) out.push({ code: "provider", level: "critical" });
  if (s.queued > BACKLOG_WARN) out.push({ code: "backlog", level: "warning" });
  if (s.failedLastHour > FAILURES_PER_HOUR_WARN) out.push({ code: "failures", level: "warning" });
  return out;
}

export function isProviderErrorCode(code: string | null | undefined): boolean {
  return !!code && PROVIDER_ERRORS.has(code);
}
