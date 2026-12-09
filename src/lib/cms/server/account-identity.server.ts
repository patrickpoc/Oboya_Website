import "server-only";

import { createServiceClient } from "@/lib/supabase/admin";

export type AccountIdentity = "customer" | "staff" | "none";

/**
 * Whether an e-mail belongs to a shop customer or a staff account (RPC is service-role only).
 * Fails closed: an RPC error throws instead of answering "none".
 */
export async function accountIdentityForEmail(email: string): Promise<AccountIdentity> {
  const { data, error } = await createServiceClient().rpc("account_identity_for_email", {
    p_email: email.trim().toLowerCase(),
  });
  if (error) throw new Error(`Identity check failed: ${error.message}`);
  return data === "customer" || data === "staff" ? data : "none";
}

/** True when the e-mail is a customer account that must never receive staff access. */
export async function isCustomerEmail(email: string): Promise<boolean> {
  return (await accountIdentityForEmail(email)) === "customer";
}
