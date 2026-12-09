import "server-only";
import nodemailer from "nodemailer";
import { EmailSendError, type EmailProvider } from "../types";

/** Simply.com: smtp.simply.com:587 + STARTTLS (never websmtp, which only serves Simply-hosted sites). */
export function classifySmtpError(error: unknown): EmailSendError {
  const e = error as { code?: string; responseCode?: number; response?: string } | null;
  const resp = (e?.response ?? "").toLowerCase();
  if (e?.code === "EAUTH" || e?.responseCode === 535) return new EmailSendError("smtp_auth");
  if (/suspend|blocked|too many|rate/.test(resp)) return new EmailSendError("smtp_suspended");
  if (e?.code === "EENVELOPE" || (e?.responseCode && [550, 551, 553, 554].includes(e.responseCode))) {
    return new EmailSendError("smtp_rejected", true);
  }
  if (e?.code === "ETIMEDOUT" || e?.code === "ESOCKET" || e?.code === "ECONNECTION") return new EmailSendError("timeout");
  return new EmailSendError("unknown");
}

export function createSmtpProvider(env: Record<string, string | undefined> = process.env): EmailProvider {
  const host = (env.SMTP_HOST || "smtp.simply.com").trim();
  if (/^websmtp\./i.test(host)) throw new Error("websmtp host is not allowed");
  const port = Number.parseInt(env.SMTP_PORT ?? "587", 10) || 587;
  if (!env.SMTP_USER || !env.SMTP_PASSWORD) throw new Error("SMTP credentials missing");
  const transport = nodemailer.createTransport({
    host,
    port,
    secure: false,
    requireTLS: true,
    tls: { minVersion: "TLSv1.2" },
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD },
    pool: false,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  return {
    name: "smtp",
    async send(mail) {
      try {
        const info = await transport.sendMail({
          from: env.EMAIL_FROM || env.SMTP_USER,
          to: mail.to,
          replyTo: mail.replyTo,
          subject: mail.subject,
          text: mail.text,
          html: mail.html,
        });
        return { id: info.messageId ?? null };
      } catch (error) {
        throw classifySmtpError(error);
      }
    },
  };
}
