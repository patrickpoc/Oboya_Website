import "server-only";

import { createServiceClient } from "@/lib/supabase/admin";
import type { AccountSettings, PaymentAccount, PublicGateway, SkuRoute } from "./types";

/** Kill switch: only the literal "true" enables payments. */
export function isPaymentsEnabled(): boolean {
  return process.env.PAYMENTS_ENABLED?.trim() === "true";
}

export function getAccountCredentials(secretRef: string): { accessToken: string; webhookSecret: string } | null {
  if (!/^[A-Z0-9_]{3,60}$/.test(secretRef)) return null;
  const accessToken = process.env[`${secretRef}_ACCESS_TOKEN`]?.trim();
  const webhookSecret = process.env[`${secretRef}_WEBHOOK_SECRET`]?.trim();
  return accessToken && webhookSecret ? { accessToken, webhookSecret } : null;
}

type AccountRow = Record<string, unknown>;

export function mapAccountRow(row: AccountRow): PaymentAccount {
  const secretRef = String(row.secret_ref ?? "");
  return {
    id: String(row.id),
    slug: String(row.slug),
    gateway: row.gateway as PaymentAccount["gateway"],
    countryCode: String(row.country_code),
    currency: String(row.currency),
    legalEntityName: String(row.legal_entity_name ?? ""),
    isDefault: row.is_default === true,
    isMixedCartAccount: row.is_mixed_cart_account === true,
    enabled: row.enabled === true,
    environment: row.environment === "live" ? "live" : "test",
    secretRef,
    statementDescriptor: String(row.statement_descriptor ?? ""),
    settings: (row.settings && typeof row.settings === "object" ? row.settings : {}) as AccountSettings,
    configured: getAccountCredentials(secretRef) !== null,
  };
}

export async function listPaymentAccounts(): Promise<PaymentAccount[]> {
  const { data, error } = await createServiceClient().from("payment_gateway_accounts").select("*");
  if (error) throw new Error(`payment accounts: ${error.message}`);
  return ((data ?? []) as AccountRow[]).map(mapAccountRow);
}

export async function getPaymentAccountBySlug(slug: string): Promise<PaymentAccount | null> {
  const { data, error } = await createServiceClient()
    .from("payment_gateway_accounts")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw new Error(`payment account: ${error.message}`);
  return data ? mapAccountRow(data as AccountRow) : null;
}

export async function listSkuRoutes(): Promise<SkuRoute[]> {
  const { data, error } = await createServiceClient()
    .from("payment_sku_routes")
    .select("account_id, match_type, match_value, priority");
  if (error) throw new Error(`payment routes: ${error.message}`);
  return ((data ?? []) as AccountRow[]).map((row) => ({
    accountId: String(row.account_id),
    matchType: row.match_type as SkuRoute["matchType"],
    matchValue: String(row.match_value),
    priority: Number(row.priority ?? 0),
  }));
}

/** Enabled accounts with credentials present, reduced to what the public checkout needs. */
export function toPublicGateways(accounts: PaymentAccount[]): PublicGateway[] {
  const seen = new Set<string>();
  const out: PublicGateway[] = [];
  for (const account of accounts) {
    if (!account.enabled || !account.configured || !account.isDefault) continue;
    const key = `${account.countryCode}:${account.currency}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ country: account.countryCode, currency: account.currency, testMode: account.environment !== "live" });
  }
  return out;
}
