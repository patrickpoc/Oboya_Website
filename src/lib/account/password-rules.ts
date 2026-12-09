/** Shared (client + server) password length rule. No composition rules (NIST 800-63B). */
export const PASSWORD_MIN_LENGTH = 9;
export const PASSWORD_MAX_LENGTH = 128;

/** Cheap strength hint for the UI (length is what matters, NIST 800-63B). */
export function passwordStrength(password: string): "short" | "ok" | "strong" {
  const n = [...password].length;
  return n < PASSWORD_MIN_LENGTH ? "short" : n < 12 ? "ok" : "strong";
}
