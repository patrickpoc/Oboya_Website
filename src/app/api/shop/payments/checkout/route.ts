import { NextResponse } from "next/server";
import { z } from "zod";
import { requireCustomerApi } from "@/lib/account/dal.server";
import { loadCheckoutSnapshot, pickAddress } from "@/lib/account/checkout.server";
import { COUNTRY_RULE_VERSION } from "@/lib/account/countries/registry";
import { readMarketplaceCurrencies } from "@/lib/cms/server/marketplace-config.server";
import { CmsReadError, readFailureResponse } from "@/lib/cms/server/strict-read";
import { locales } from "@/i18n/routing";
import { noStoreHeaders } from "@/lib/security/http-cache";
import { isSameOrigin, readBoundedJson } from "@/lib/security/public-request";
import { createServiceClient, isServiceRoleConfigured } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getPaymentEligibility } from "@/lib/shop/checkout/payment";
import { validateLines } from "@/lib/shop/checkout/validate-lines.server";
import {
  getAccountCredentials,
  isPaymentsEnabled,
  listPaymentAccounts,
  listSkuRoutes,
  toPublicGateways,
} from "@/lib/shop/payments/accounts.server";
import { applyPaymentEvent } from "@/lib/shop/payments/apply-event.server";
import { paymentsBaseUrl } from "@/lib/shop/payments/base-url";
import { createMpPreference } from "@/lib/shop/payments/mercadopago.server";
import { isAllowedMpRedirectUrl } from "@/lib/shop/payments/mercadopago-map";
import { resolveCartRouting } from "@/lib/shop/payments/routing";
import type { PayableLine } from "@/lib/shop/payments/types";

export const runtime = "nodejs";

const BODY_MAX_BYTES = 32 * 1024;
const ORDERS_PER_10_MIN = 10;

// Only productId/variantId/quantity/sample are read; any client price or total is ignored.
const bodySchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().min(1).max(120),
        variantId: z.string().max(120).nullish(),
        quantity: z.number(),
        sample: z.boolean().optional(),
      })
    )
    .max(50)
    .default([]),
  currency: z.string().regex(/^[A-Z]{3}$/),
  locale: z.enum(locales).optional(),
  dryRun: z.boolean().optional(),
  confirmTest: z.boolean().optional(),
  orderId: z.string().uuid().optional(),
});

// Optional per-click key (UUID from the client); same company + key within 24h returns the first attempt.
const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,120}$/;

const round2 = (n: number) => Math.round(n * 100) / 100;
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: noStoreHeaders });

type OrderRow = { id: string; company_id: string; kind: string; status: string; currency: string; country_code: string };
type ItemRow = { sku: string; name: string; quantity: number; unit_price: number | null; meta: Record<string, unknown> | null };

/** Retry on an existing awaiting_payment order: the frozen snapshot is paid, not today's catalogue. */
async function linesFromOrder(orderId: string, companyId: string) {
  const db = createServiceClient();
  const { data: order } = await db
    .from("customer_orders")
    .select("id, company_id, kind, status, currency, country_code")
    .eq("id", orderId)
    .maybeSingle();
  const o = order as OrderRow | null;
  if (!o || o.company_id !== companyId || o.kind !== "purchase" || o.status !== "awaiting_payment") return null;
  const { data: items } = await db
    .from("customer_order_items")
    .select("sku, name, quantity, unit_price, meta")
    .eq("order_id", orderId)
    .order("position");
  const lines: PayableLine[] = ((items ?? []) as ItemRow[]).map((item) => ({
    productId: String(item.meta?.productId ?? ""),
    variantId: (item.meta?.variantId as string | null) ?? null,
    sku: item.sku,
    name: item.name,
    quantity: Number(item.quantity),
    saleMode: "stock",
    unitPrice: item.unit_price,
  }));
  return { lines, currency: o.currency, countryCode: o.country_code };
}

export async function POST(request: Request) {
  if (!isPaymentsEnabled()) return json({ error: "payments_disabled" }, 404);
  if (!isSupabaseConfigured() || !isServiceRoleConfigured()) return json({ error: "Service unavailable" }, 503);
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403);
  const auth = await requireCustomerApi();
  if (!auth.ok) return json({ error: auth.error }, auth.status);
  const read = await readBoundedJson(request, BODY_MAX_BYTES);
  if (!read.ok) return json({ error: "Invalid body" }, read.status);
  const parsed = bodySchema.safeParse(read.body);
  if (!parsed.success) return json({ error: "Invalid body" }, 400);
  const body = parsed.data;
  const rawKey = request.headers.get("idempotency-key");
  if (rawKey !== null && !IDEMPOTENCY_KEY.test(rawKey)) return json({ error: "Invalid body" }, 400);

  try {
    const snapshot = await loadCheckoutSnapshot(auth.user.id, auth.profile);
    if (!snapshot.completeness.complete || !snapshot.company) {
      return json({ error: "profile_incomplete", missing: snapshot.completeness.missing }, 400);
    }
    const company = snapshot.company;
    if (body.items.some((item) => item.sample)) return json({ error: "payment_unavailable", reason: "sample_in_cart" }, 409);

    // The market is the company's country, never the client's.
    let countryCode = company.countryCode;
    let currency = body.currency;
    let lines: PayableLine[];
    if (body.orderId) {
      const existing = await linesFromOrder(body.orderId, company.id);
      if (!existing) return json({ error: "order_not_payable" }, 409);
      ({ lines, currency, countryCode } = existing);
    } else {
      if (!body.items.length) return json({ error: "At least one product is required" }, 400);
      const catalog = await readMarketplaceCurrencies();
      const market = catalog.countries.find((entry) => entry.code === countryCode);
      const allowed = new Set([...catalog.currencies, ...(market?.currencies ?? []), market?.defaultCurrency]);
      if (!market || !allowed.has(currency)) return json({ error: "Invalid currency" }, 400);
      const validated = await validateLines({ items: body.items, countryCode, currency, source: "api/shop/payments/checkout" });
      if (!validated.ok) return json({ error: validated.error, sku: validated.sku }, validated.status);
      lines = validated.lines.map((line) => ({ ...line, unitPrice: line.unitPrice === null ? null : round2(line.unitPrice) }));
    }

    const accounts = (await listPaymentAccounts()).filter((account) => account.gateway === "mercadopago");
    const eligibility = getPaymentEligibility({ lines, countryCode, currency, gateways: toPublicGateways(accounts) });
    if (!eligibility.eligible) {
      return body.dryRun ? json({ eligible: false, reason: eligibility.reason }) : json({ error: "payment_unavailable", reason: eligibility.reason }, 409);
    }
    const routing = resolveCartRouting({ lines, gateway: "mercadopago", countryCode, accounts, routes: await listSkuRoutes() });
    if (!routing.ok) return json({ error: "payment_unavailable", reason: routing.reason }, 409);
    const { payee, allocation, mixed } = routing;
    if (payee.currency !== currency) {
      return body.dryRun ? json({ eligible: false, reason: "currency_mismatch" }) : json({ error: "payment_unavailable", reason: "currency_mismatch" }, 409);
    }
    if (body.dryRun) return json({ eligible: true });
    // The payee (after SKU routing) is the authority: a non-live account never charges, so the buyer must acknowledge it.
    if (payee.environment !== "live" && body.confirmTest !== true) return json({ error: "test_confirmation_required" }, 409);

    const credentials = getAccountCredentials(payee.secretRef);
    const baseUrl = paymentsBaseUrl(request);
    if (!credentials || !baseUrl) return json({ error: "payment_unavailable", reason: "disabled" }, 409);

    const db = createServiceClient();
    const since = new Date(Date.now() - 10 * 60_000).toISOString();
    const { count } = await db
      .from("customer_orders")
      .select("id", { count: "exact", head: true })
      .eq("company_id", company.id)
      .eq("kind", "purchase")
      .gte("created_at", since);
    if ((count ?? 0) >= ORDERS_PER_10_MIN) return json({ error: "rate_limited" }, 429);

    const locale = body.locale ?? auth.profile.locale;
    const expiresAt = new Date(Date.now() + Math.min(Math.max(payee.settings.preference_expiration_minutes ?? 60, 10), 1440) * 60_000);
    const identification =
      company.taxId && (company.taxIdType === "cnpj" || company.taxIdType === "cpf")
        ? { type: company.taxIdType === "cnpj" ? ("CNPJ" as const) : ("CPF" as const), number: company.taxId.replace(/\D/g, "") }
        : undefined;
    const payerName = auth.profile.fullName ?? company.legalName;
    const email = auth.user.email ?? "";

    const { data, error } = await db.rpc("payment_create_attempt", {
      p: {
        user_id: auth.user.id,
        company_id: company.id,
        order_id: body.orderId ?? null,
        currency,
        country_rule_version: COUNTRY_RULE_VERSION,
        contact: { name: payerName, email, phone: auth.profile.phoneE164 ?? "" },
        billing_address: pickAddress(snapshot.addresses, "billing"),
        shipping_address: pickAddress(snapshot.addresses, "shipping"),
        account_id: payee.id,
        payer: { email, name: payerName, identification },
        allocation,
        mixed_cart: mixed,
        client_key: rawKey,
        expires_at: expiresAt.toISOString(),
        amount: allocation.total,
        items: lines.map((line) => ({
          sku: line.sku,
          name: line.name ?? line.sku,
          quantity: line.quantity,
          unit_price: line.unitPrice,
          currency,
          meta: { productId: line.productId, variantId: line.variantId ?? null, saleMode: line.saleMode },
        })),
      },
    });
    if (error) {
      const message = error.message ?? "";
      if (/insufficient_stock/.test(message)) return json({ error: "insufficient_stock" }, 409);
      if (/amount_mismatch/.test(message)) return json({ error: "amount_mismatch" }, 409);
      if (/invalid_order(?!_state)/.test(message)) return json({ error: "invalid_order" }, 400);
      if (/company_not_active/.test(message)) return json({ error: "company_blocked" }, 403);
      if (/forbidden|42501/.test(message) || error.code === "42501") return json({ error: "forbidden" }, 403);
      if (/too_many_open_attempts/.test(message)) return json({ error: "too_many_open_attempts" }, 429);
      if (/currency_mismatch/.test(message)) return json({ error: "payment_unavailable", reason: "currency_mismatch" }, 409);
      if (/invalid_order_state|payment_in_progress|gateway_disabled/.test(message)) return json({ error: "order_not_payable" }, 409);
      throw new Error(message);
    }
    const created = data as {
      reused?: boolean;
      already_paid?: boolean;
      order_id: string;
      attempt_id: string;
      reference: string;
      idempotency_key?: string;
      redirect_url?: string;
    };
    if (created.already_paid) return json({ error: "already_paid", orderId: created.order_id }, 409);
    if (created.reused) {
      // Same click replayed while the first request is still talking to the gateway.
      if (!created.redirect_url) return json({ error: "payment_in_progress", orderId: created.order_id }, 409);
      return json({ attemptId: created.attempt_id, orderId: created.order_id, reference: created.reference, redirectUrl: created.redirect_url, reused: true });
    }

    try {
      const preference = await createMpPreference({
        accessToken: credentials.accessToken,
        idempotencyKey: created.idempotency_key ?? created.attempt_id,
        attemptId: created.attempt_id,
        orderId: created.order_id,
        accountSlug: payee.slug,
        lines,
        currency,
        payer: { email, name: payerName, identification },
        settings: payee.settings,
        statementDescriptor: payee.statementDescriptor,
        baseUrl,
        locale,
        environment: payee.environment,
      });
      if (!isAllowedMpRedirectUrl(preference.redirectUrl)) throw new Error("unexpected redirect host");
      const { data: marked, error: markError } = await db
        .from("payment_attempts")
        .update({ status: "redirected", provider_preference_id: preference.id, redirect_url: preference.redirectUrl })
        .eq("id", created.attempt_id)
        .eq("status", "created")
        .select("id");
      // Fail closed: never hand out a redirect the attempt row does not know about.
      if (markError || !marked?.length) throw new Error("could not mark attempt redirected");
      return json({ attemptId: created.attempt_id, orderId: created.order_id, reference: created.reference, redirectUrl: preference.redirectUrl });
    } catch (gatewayError) {
      console.error("payment preference failed:", gatewayError instanceof Error ? gatewayError.message : "unknown");
      // Give the reserved stock back; the order stays awaiting_payment so the customer can retry.
      await applyPaymentEvent({ attempt_id: created.attempt_id, status: "cancelled" }, { notify: false }).catch(() => undefined);
      return json({ error: "gateway_error", orderId: created.order_id }, 502);
    }
  } catch (error) {
    if (error instanceof CmsReadError) return readFailureResponse(error);
    console.error("payment checkout failed:", error instanceof Error ? error.message : "unknown");
    return json({ error: "Failed to start payment" }, 500);
  }
}
