import { groupForDigest, nextAttempt, readBudget, remainingSlots } from "./policy";
import { normalizeEmailLocale, renderEmail, type EmailMessages } from "./templates/render";
import {
  EMAIL_TEMPLATES, EmailSendError, type EmailLocale, type EmailProvider, type EmailTemplate, type OutboxRow,
} from "./types";

export type OutboxStore = {
  sentSince(since: Date): Promise<number>;
  claim(limit: number): Promise<OutboxRow[]>;
  markSent(ids: string[], info: { provider: string; messageId: string | null }): Promise<void>;
  markFailed(ids: string[], info: { status: "queued" | "failed"; nextAt?: Date; error: string }): Promise<void>;
};

export type WorkerDeps = {
  store: OutboxStore;
  provider: EmailProvider | null;
  isPaused: () => Promise<boolean>;
  loadMessages: (locale: EmailLocale) => Promise<EmailMessages>;
  dpoEmail: () => Promise<string>;
  from: string;
  replyTo?: string;
  now?: () => Date;
  budget?: { hourly: number; burst: number };
};

export type WorkerResult = {
  skipped?: "paused" | "not_configured" | "budget";
  claimed: number; sent: number; retried: number; failed: number;
};

export async function processOutbox(deps: WorkerDeps): Promise<WorkerResult> {
  const result: WorkerResult = { claimed: 0, sent: 0, retried: 0, failed: 0 };
  const now = deps.now ?? (() => new Date());
  if (await deps.isPaused()) return { ...result, skipped: "paused" };
  if (!deps.provider) return { ...result, skipped: "not_configured" };

  const budget = deps.budget ?? readBudget();
  const sentLastHour = await deps.store.sentSince(new Date(now().getTime() - 3_600_000));
  const slots = remainingSlots(sentLastHour, budget);
  if (slots <= 0) return { ...result, skipped: "budget" };

  const rows = await deps.store.claim(slots);
  result.claimed = rows.length;
  if (!rows.length) return result;
  const dpoEmail = await deps.dpoEmail();
  const { singles, digests } = groupForDigest(rows);

  const units: { rows: OutboxRow[]; template: EmailTemplate }[] = [
    ...singles.map((r) => ({ rows: [r], template: r.template as EmailTemplate })),
    ...digests.map((g) => ({ rows: g, template: "digest" as EmailTemplate })),
  ];

  for (const unit of units) {
    const head = unit.rows[0];
    const ids = unit.rows.map((r) => r.id);
    try {
      if (!EMAIL_TEMPLATES.includes(unit.template)) throw new EmailSendError("unknown", true);
      const locale = normalizeEmailLocale(head.locale);
      const params = unit.template === "digest" && unit.rows.length > 1
        ? { ...head.params, count: unit.rows.length }
        : head.params;
      const rendered = renderEmail(unit.template, params ?? {}, await deps.loadMessages(locale), { locale, dpoEmail });
      const { id } = await deps.provider.send({ ...rendered, to: head.to_email, from: deps.from, replyTo: deps.replyTo });
      await deps.store.markSent(ids, { provider: deps.provider.name, messageId: id });
      result.sent++;
    } catch (error) {
      const err = error instanceof EmailSendError ? error : new EmailSendError("unknown");
      const next = nextAttempt(Math.max(...unit.rows.map((r) => r.attempts)), now(), err.permanent);
      await deps.store.markFailed(ids, {
        status: next.status, nextAt: next.status === "queued" ? next.at : undefined, error: err.code,
      });
      if (next.status === "queued") result.retried++; else result.failed++;
      // Auth/suspension affects every remaining item: stop instead of burning attempts.
      if (err.code === "smtp_auth" || err.code === "smtp_suspended") {
        const rest = units.slice(units.indexOf(unit) + 1);
        for (const u of rest) {
          await deps.store.markFailed(u.rows.map((r) => r.id), {
            status: "queued", nextAt: next.status === "queued" ? next.at : new Date(now().getTime() + 3_600_000), error: err.code,
          });
          result.retried++;
        }
        break;
      }
    }
  }
  return result;
}
