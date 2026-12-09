import "server-only";

import { createHash } from "node:crypto";

import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/lib/account/password-rules";

export type PasswordProblem = "tooShort" | "tooLong" | "breached";

/** HIBP k-anonymity: only the first 5 SHA-1 hex chars leave the server. Fails open if HIBP is unreachable. */
export async function isPasswordBreached(password: string, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const sha = createHash("sha1").update(password, "utf8").digest("hex").toUpperCase();
  const prefix = sha.slice(0, 5);
  const suffix = sha.slice(5);
  try {
    const res = await fetchImpl(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { "Add-Padding": "true", "User-Agent": "oboya-account" },
      signal: AbortSignal.timeout(2500),
      cache: "no-store",
    });
    if (!res.ok) return false;
    const text = await res.text();
    return text.split("\n").some((line) => {
      const [hash, count] = line.trim().split(":");
      return hash === suffix && Number(count) > 0;
    });
  } catch {
    return false;
  }
}

/** Length only (no composition rules) + breach check. */
export async function checkPassword(password: string, fetchImpl: typeof fetch = fetch): Promise<PasswordProblem | null> {
  if ([...password].length < PASSWORD_MIN_LENGTH) return "tooShort";
  if (password.length > PASSWORD_MAX_LENGTH) return "tooLong";
  return (await isPasswordBreached(password, fetchImpl)) ? "breached" : null;
}
