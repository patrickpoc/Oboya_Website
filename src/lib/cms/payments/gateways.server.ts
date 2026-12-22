import "server-only";

import { createServiceClient } from "@/lib/supabase/admin";
import { checkMpAccount } from "@/lib/shop/payments/mercadopago.server";
import { getAccountCredentials } from "@/lib/shop/payments/accounts.server";
import type { AccountPatch } from "./validation";

type Row = Record<string, unknown>;

export type GatewayAdminAccount = {
  id: string;
  slug: string;
  gateway: "mercadopago" | "stripe";
  countryCode: string;
  currency: string;
  legalEntityName: string;
  taxId: string;
  isDefault: boolean;
  isMixedCartAccount: boolean;
  enabled: boolean;
  environment: "test" | "live";
  statementDescriptor: string;
  settings: Record<string, unknown>;
  supportedMethods: Array<{ id: string; name: string; type: string }>;
  /** Presence only; values never leave the server. */
  credentials: { accessToken: boolean; webhookSecret: boolean; configured: boolean };
  webhookPath: string;
  lastWebhookAt: string | null;
  lastWebhookType: string | null;
  lastHealthAt: string | null;
  lastHealthOk: boolean | null;
  lastHealthError: string | null;
};

function credentialPresence(gateway: string, secretRef: string) {
  const present = (suffix: string) => /^[A-Z0-9_]{3,60}$/.test(secretRef) && !!process.env[`${secretRef}_${suffix}`]?.trim();
  const accessToken = present(gateway === "stripe" ? "SECRET_KEY" : "ACCESS_TOKEN");
  const webhookSecret = present("WEBHOOK_SECRET");
  const configured = gateway === "mercadopago" ? getAccountCredentials(secretRef) !== null : accessToken && webhookSecret;
  return { accessToken, webhookSecret, configured };
}

export function mapAdminAccount(row: Row, lastWebhookType: string | null = null): GatewayAdminAccount {
  const gateway = row.gateway === "stripe" ? "stripe" : "mercadopago";
  const methods = Array.isArray(row.supported_methods) ? (row.supported_methods as GatewayAdminAccount["supportedMethods"]) : [];
  return {
    id: String(row.id),
    slug: String(row.slug),
    gateway,
    countryCode: String(row.country_code),
    currency: String(row.currency),
    legalEntityName: String(row.legal_entity_name ?? ""),
    taxId: String(row.tax_id ?? ""),
    isDefault: row.is_default === true,
    isMixedCartAccount: row.is_mixed_cart_account === true,
    enabled: row.enabled === true,
    environment: row.environment === "live" ? "live" : "test",
    statementDescriptor: String(row.statement_descriptor ?? ""),
    settings: row.settings && typeof row.settings === "object" ? (row.settings as Record<string, unknown>) : {},
    supportedMethods: methods,
    credentials: credentialPresence(gateway, String(row.secret_ref ?? "")),
    webhookPath: `/api/shop/payments/webhooks/${gateway}/${String(row.slug)}`,
    lastWebhookAt: (row.last_webhook_at as string | null) ?? null,
    lastWebhookType,
    lastHealthAt: (row.last_health_at as string | null) ?? null,
    lastHealthOk: typeof row.last_health_ok === "boolean" ? row.last_health_ok : null,
    lastHealthError: (row.last_health_error as string | null) ?? null,
  };
}

export async function listGatewayAccounts(): Promise<GatewayAdminAccount[]> {
  const db = createServiceClient();
  const { data, error } = await db
    .from("payment_gateway_accounts")
    .select("*")
    .order("gateway")
    .order("country_code")
    .order("is_default", { ascending: false })
    .order("slug");
  if (error) throw new Error(`gateways: ${error.message}`);
  // Latest event type per account (type only, never payloads).
  const { data: events } = await db
    .from("payment_webhook_events")
    .select("account_id, event_type")
    .order("received_at", { ascending: false })
    .limit(200);
  const lastType = new Map<string, string>();
  for (const ev of (events ?? []) as Row[]) {
    const id = String(ev.account_id ?? "");
    if (id && !lastType.has(id) && ev.event_type) lastType.set(id, String(ev.event_type));
  }
  return ((data ?? []) as Row[]).map((row) => mapAdminAccount(row, lastType.get(String(row.id)) ?? null));
}

export class GatewayError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

async function getRow(id: string): Promise<Row> {
  const { data, error } = await createServiceClient().from("payment_gateway_accounts").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`gateway: ${error.message}`);
  if (!data) throw new GatewayError(404, "Not found");
  return data as Row;
}

export async function getGatewayEnvironment(id: string): Promise<"test" | "live"> {
  return mapAdminAccount(await getRow(id)).environment;
}

/** Applies a validated patch atomically (lock, default guard, flags, columns) inside `payment_patch_account`. */
export async function patchGatewayAccount(id: string, patch: AccountPatch): Promise<{ before: GatewayAdminAccount; after: GatewayAdminAccount }> {
  const before = mapAdminAccount(await getRow(id));
  if (Object.keys(patch).length > 0) {
    const { error } = await createServiceClient().rpc("payment_patch_account", { p_account_id: id, p_patch: patch });
    if (error) {
      if (error.message.includes("default_must_move")) throw new GatewayError(409, "default_must_move");
      if (error.message.includes("account_not_found")) throw new GatewayError(404, "Not found");
      throw new Error(`gateway: ${error.message}`);
    }
  }
  return { before, after: mapAdminAccount(await getRow(id)) };
}

/** Live check with the env credentials; stores the outcome (never the error body or token). */
export async function runGatewayHealth(id: string): Promise<GatewayAdminAccount> {
  const db = createServiceClient();
  const row = await getRow(id);
  const account = mapAdminAccount(row);
  let ok = false;
  let errorText: string | null = null;
  let methods: GatewayAdminAccount["supportedMethods"] | null = null;
  if (account.gateway !== "mercadopago") {
    errorText = "not_supported";
  } else {
    const creds = getAccountCredentials(String(row.secret_ref ?? ""));
    if (!creds) errorText = "credentials_missing";
    else {
      try {
        methods = (await checkMpAccount(creds.accessToken)).methods;
        ok = true;
      } catch (error) {
        errorText = error instanceof Error ? error.message.slice(0, 200) : "failed";
      }
    }
  }
  const { error } = await db.from("payment_gateway_accounts").update({
    last_health_at: new Date().toISOString(),
    last_health_ok: ok,
    last_health_error: errorText,
    ...(methods ? { supported_methods: methods } : {}),
  }).eq("id", id);
  if (error) throw new Error(`gateway health: ${error.message}`);
  return mapAdminAccount(await getRow(id));
}

export type PaymentsOps = { deadOutbox: number; invalidWebhooks: number; staffActionOrders: number };

/** Counters for the gateways header: stuck CRM outbox rows, invalid webhooks (24h), orders flagged by payment events. */
export async function getPaymentsOps(): Promise<PaymentsOps> {
  const db = createServiceClient();
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const count = (n: number | null, error: { message: string } | null, label: string) => {
    if (error) throw new Error(`payments ops ${label}: ${error.message}`);
    return n ?? 0;
  };
  const [outbox, hooks, events] = await Promise.all([
    db.from("integration_outbox").select("id", { count: "exact", head: true }).eq("status", "dead"),
    db.from("payment_gateway_accounts").select("id", { count: "exact", head: true }).gte("last_invalid_webhook_at", since),
    db.from("customer_order_events").select("order_id").in("kind", ["duplicate_payment", "oversold"]).order("created_at", { ascending: false }).limit(1000),
  ]);
  if (events.error) throw new Error(`payments ops events: ${events.error.message}`);
  const orderIds = [...new Set(((events.data ?? []) as Row[]).map((e) => String(e.order_id)))];
  let staffActionOrders = 0;
  if (orderIds.length > 0) {
    const flagged = await db.from("customer_orders").select("id", { count: "exact", head: true }).in("id", orderIds).eq("needs_staff_action", true);
    staffActionOrders = count(flagged.count, flagged.error, "orders");
  }
  return {
    deadOutbox: count(outbox.count, outbox.error, "outbox"),
    invalidWebhooks: count(hooks.count, hooks.error, "webhooks"),
    staffActionOrders,
  };
}
