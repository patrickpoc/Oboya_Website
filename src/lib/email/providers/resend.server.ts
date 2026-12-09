import "server-only";
import { EmailSendError, type EmailProvider } from "../types";

/** REST only (no SDK). Update SPF/DKIM before use: plans/customer-accounts.md 16.5. */
export function createResendProvider(env: Record<string, string | undefined> = process.env): EmailProvider {
  const key = env.RESEND_API_KEY;
  if (!key) throw new Error("RESEND_API_KEY missing");
  return {
    name: "resend",
    async send(mail) {
      let res: Response;
      try {
        res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            from: mail.from, to: [mail.to], subject: mail.subject, text: mail.text, html: mail.html,
            ...(mail.replyTo ? { reply_to: mail.replyTo } : {}),
          }),
          signal: AbortSignal.timeout(15_000),
        });
      } catch {
        throw new EmailSendError("timeout");
      }
      if (!res.ok) throw new EmailSendError("provider_http", res.status >= 400 && res.status < 500 && res.status !== 429);
      const body = (await res.json().catch(() => null)) as { id?: string } | null;
      return { id: body?.id ?? null };
    },
  };
}
