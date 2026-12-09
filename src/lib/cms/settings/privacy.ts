import { isValidEmail } from "@/lib/security/email";

export const DEFAULT_DPO_EMAIL = "info@oboya-horticulture.com";

export type CmsSettings = {
  privacy: { dpoEmail: string };
  /** Transactional e-mail kill switch (admin e-mail outbox page). */
  email: { paused: boolean };
};

export const DEFAULT_CMS_SETTINGS: CmsSettings = {
  privacy: { dpoEmail: DEFAULT_DPO_EMAIL },
  email: { paused: false },
};

/** Never throws: anything missing or invalid falls back to the defaults. */
export function normalizeCmsSettings(raw: unknown): CmsSettings {
  const root = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const privacy =
    root.privacy && typeof root.privacy === "object"
      ? (root.privacy as Record<string, unknown>)
      : {};
  const dpo = typeof privacy.dpoEmail === "string" ? privacy.dpoEmail.trim().toLowerCase() : "";
  const email = root.email && typeof root.email === "object" ? (root.email as Record<string, unknown>) : {};
  return {
    privacy: { dpoEmail: dpo && isValidEmail(dpo) ? dpo : DEFAULT_DPO_EMAIL },
    email: { paused: email.paused === true },
  };
}

/** Validates a PATCH body; returns an error code instead of silently defaulting. */
export function parseCmsSettingsPatch(
  raw: unknown
): { ok: true; dpoEmail: string } | { ok: false } {
  const privacy = (raw as { privacy?: { dpoEmail?: unknown } } | null)?.privacy;
  const dpo = typeof privacy?.dpoEmail === "string" ? privacy.dpoEmail.trim().toLowerCase() : "";
  return dpo && dpo.length <= 254 && isValidEmail(dpo) ? { ok: true, dpoEmail: dpo } : { ok: false };
}
