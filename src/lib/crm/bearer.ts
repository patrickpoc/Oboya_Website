import { createHash, timingSafeEqual } from "node:crypto";

const digest = (v: string) => createHash("sha256").update(v).digest();

/** Constant-time check of `Authorization: Bearer <secret>`. */
export function isValidBearer(header: string | null, secret: string | undefined): boolean {
  if (!secret) return false;
  return timingSafeEqual(digest(header ?? ""), digest(`Bearer ${secret}`));
}
