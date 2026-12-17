import { canAccessUser } from "@/lib/cms/permissions/access-resolve";
import type { CmsUser } from "@/lib/cms/types";

type Viewer = Pick<CmsUser, "role" | "permissionOverrides">;
type WithAccount = { accountSlug?: string | null; accountLabel?: string | null };

export const canViewPayments = (user: Viewer) => canAccessUser(user, "payments", "view");

/** Receiving-account slugs / legal entity names, tax ids and attempts are `payments` data; customers-only staff never get them. */
export function redactPayment<T extends WithAccount & { payment?: unknown }>(row: T, user: Viewer): T {
  if (canViewPayments(user)) return row;
  const next = { ...row, accountSlug: null, accountLabel: null };
  if ("payment" in next) next.payment = null;
  return next;
}
