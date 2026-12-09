import "server-only";
import type { EmailProvider } from "../types";
import { createResendProvider } from "./resend.server";
import { createSmtpProvider } from "./smtp.server";

/** Dev only: logs the event without recipient or content. */
const logProvider: EmailProvider = {
  name: "log",
  async send(mail) {
    console.info("[email:log]", { subjectLength: mail.subject.length });
    return { id: null };
  },
};

/** Returns null when the provider is not configured (the worker then leaves the queue untouched). */
export function getEmailProvider(env: Record<string, string | undefined> = process.env): EmailProvider | null {
  const name = (env.EMAIL_PROVIDER || (process.env.NODE_ENV === "production" ? "" : "log")).trim();
  try {
    if (name === "smtp") return createSmtpProvider(env);
    if (name === "resend") return createResendProvider(env);
    if (name === "log" && process.env.NODE_ENV !== "production") return logProvider;
  } catch {
    return null;
  }
  return null;
}

export const emailFrom = (env: Record<string, string | undefined> = process.env) =>
  env.EMAIL_FROM || env.SMTP_USER || "noreply@oboya-horticulture.com";
