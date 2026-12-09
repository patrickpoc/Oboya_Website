import "server-only";
import type { EmailLocale } from "../types";
import type { EmailMessages } from "./render";

/** Loads the `emails` namespace; locales not translated yet fall back to English. */
export async function loadEmailMessages(locale: EmailLocale): Promise<EmailMessages> {
  try {
    const mod = await import(`../../../../messages/${locale}/emails.json`);
    return (mod.default ?? mod) as EmailMessages;
  } catch {
    const mod = await import("../../../../messages/en/emails.json");
    return (mod.default ?? mod) as EmailMessages;
  }
}
