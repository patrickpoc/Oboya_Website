export type EmailLocale = "en" | "pt-BR" | "es" | "zh-CN";

export const EMAIL_TEMPLATES = [
  "rfqReceived", "completeProfile", "quoted", "expiring", "message",
  "digest", "accepted", "invite", "deleted", "exported",
  "staff_rfq_received", "staff_customer_action", "staff_message",
  "paymentPending", "paymentReceived", "paymentFailed",
] as const;
export type EmailTemplate = (typeof EMAIL_TEMPLATES)[number];

/** 1 = highest. Matches customer_email_outbox.priority (1..5). */
export type EmailPriority = 1 | 2 | 3 | 4 | 5;

export type OutboxStatus = "queued" | "sending" | "sent" | "failed" | "cancelled";

/** Only identifiers and short values; never prices, items or free text. */
export type EmailParams = {
  reference?: string;
  /** Site-relative path (starts with "/"); the locale prefix is added when rendering. */
  path?: string;
  validUntil?: string;
  salesName?: string;
  count?: number;
  missing?: string[];
  /** Customer order action (staff_customer_action): cancel | request_revision | accept | decline. */
  action?: string;
};

export type EnqueueEmailInput = {
  to: string;
  template: EmailTemplate;
  params?: EmailParams;
  locale?: string;
  toUserId?: string | null;
  priority?: EmailPriority;
  dedupeKey?: string;
};

export type EnqueueResult =
  | { ok: true; queued: true }
  | { ok: true; queued: false; deduped: true }
  | { ok: false; error: string };

/** Row of public.customer_email_outbox (columns the worker reads). */
export type OutboxRow = {
  id: string;
  to_email: string;
  to_user_id: string | null;
  template: string;
  locale: string;
  params: EmailParams;
  priority: number;
  attempts: number;
  created_at: string;
};

export type RenderedEmail = { subject: string; text: string; html: string };

export type OutgoingEmail = RenderedEmail & { to: string; from: string; replyTo?: string };

export type EmailProvider = {
  name: "smtp" | "resend" | "log";
  send(mail: OutgoingEmail): Promise<{ id: string | null }>;
};

/** Short, PII-free error codes stored in last_error. */
export type EmailErrorCode =
  | "smtp_auth" | "smtp_suspended" | "smtp_rejected" | "timeout" | "provider_http" | "unknown";

export class EmailSendError extends Error {
  constructor(public code: EmailErrorCode, public permanent = false) {
    super(code);
  }
}
