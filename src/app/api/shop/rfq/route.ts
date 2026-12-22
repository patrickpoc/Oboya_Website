import { NextResponse } from "next/server";
import { addQuoteSubmissionWithReference, nextQuoteReference } from "@/lib/cms/server/forms.server";
import { requireCustomerApi } from "@/lib/account/dal.server";
import { loadCheckoutSnapshot, pickAddress } from "@/lib/account/checkout.server";
import { COUNTRY_RULE_VERSION } from "@/lib/account/countries/registry";
import { enqueueEmail } from "@/lib/email/enqueue.server";
import { notifyStaffRfqReceived } from "@/lib/email/staff-notify.server";
import { isSameOrigin, readBoundedJson } from "@/lib/security/public-request";
import { verifyTurnstile } from "@/lib/security/turnstile.server";
import { createServiceClient } from "@/lib/supabase/admin";
import { scheduleCrmForward } from "@/lib/crm/forward.server";
import { CmsReadError, readFailureResponse } from "@/lib/cms/server/strict-read";
import {
  readMarketplaceCurrencies,
  readMarketplaceShopConfig,
} from "@/lib/cms/server/marketplace-config.server";
import { readMapLocations } from "@/lib/map-locations.server";
import { composeRfqMessage, parseDelivery, summarizeRfqExtras } from "@/lib/shop/checkout/delivery";
import { summarizeQuoteLines } from "@/lib/shop/quote-pricing";
import { validateLines } from "@/lib/shop/checkout/validate-lines.server";
import { isValidEmail } from "@/lib/security/email";
import { sanitizeLeadContext } from "@/lib/forms/lead-context";
import { assertFormRateLimit } from "@/lib/security/rate-limit";
import { clientIpFromRequest, hashClientIp } from "@/lib/security/client-ip";
import { PRIVACY_NOTICE_VERSION } from "@/lib/security/privacy-notice";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { isServiceRoleConfigured } from "@/lib/supabase/admin";

const COMPANY_MAX = 120;
const NAME_MAX = 120;
const PHONE_MAX = 32;
const MESSAGE_MAX = 500;
const ITEMS_MAX = 50;
const BODY_MAX_BYTES = 64 * 1024;

function asString(value: unknown): string {
  return String(value ?? "").trim();
}

export async function POST(request: Request) {
  if (isSupabaseConfigured() && !isServiceRoleConfigured()) {
    return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  }

  try {
    const shopConfig = await readMarketplaceShopConfig();
    if (!shopConfig.rfq.enabled) {
      return NextResponse.json({ error: "Quote requests are disabled" }, { status: 403 });
    }

    // requireAccount on: identity comes from the session/profile, never from the client payload.
    const accountMode = shopConfig.rfq.requireAccount === true;
    let customer: Awaited<ReturnType<typeof requireCustomerApi>> & { ok: true } | null = null;
    let snapshot: Awaited<ReturnType<typeof loadCheckoutSnapshot>> | null = null;
    let body: Record<string, unknown>;
    if (!isSameOrigin(request)) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    if (accountMode) {
      if (!isSupabaseConfigured()) {
        return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
      }
      const auth = await requireCustomerApi();
      if (!auth.ok) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
      }
      const read = await readBoundedJson(request, BODY_MAX_BYTES);
      if (!read.ok) {
        return NextResponse.json({ error: "Invalid body" }, { status: read.status });
      }
      // Authenticated account-mode request: no captcha (the session is the proof); Turnstile guards anonymous mode only.
      body = (read.body ?? {}) as Record<string, unknown>;
      snapshot = await loadCheckoutSnapshot(auth.user.id, auth.profile);
      if (!snapshot.completeness.complete || !snapshot.company) {
        return NextResponse.json(
          { error: "profile_incomplete", missing: snapshot.completeness.missing },
          { status: 400 }
        );
      }
      customer = auth;
    } else {
      const read = await readBoundedJson(request, BODY_MAX_BYTES);
      if (!read.ok) {
        return NextResponse.json({ error: "Invalid body" }, { status: read.status });
      }
      body = (read.body ?? {}) as Record<string, unknown>;
      if (!(await verifyTurnstile(body.captchaToken, clientIpFromRequest(request), "rfq"))) {
        return NextResponse.json({ error: "captcha_failed" }, { status: 400 });
      }
    }

    const company = customer ? snapshot!.company!.legalName : asString(body.company);
    const contactName = customer ? (customer.profile.fullName ?? "") : asString(body.contactName);
    const email = customer ? (customer.user.email ?? "") : asString(body.email);
    const phone = customer ? (customer.profile.phoneE164 ?? "") : asString(body.phone);
    // Account mode: the market is the company's country (snapshot), never the client's; currency is still validated
    // against that market below.
    const country = customer ? "" : asString(body.country);
    const countryCode = customer ? snapshot!.company!.countryCode : asString(body.countryCode);
    const currency = asString(body.currency) || (customer ? (snapshot!.company!.defaultCurrency ?? "") : "");
    const message = asString(body.message);
    const officeIdRaw = asString(body.officeId);
    const officeId = officeIdRaw || null;
    const privacyAccepted = body.privacyAccepted === true;
    const marketingOptIn = body.marketingOptIn === true;
    const items = Array.isArray(body.items) ? body.items : [];

    if (!company || !contactName || !email || !phone) {
      return NextResponse.json(
        { error: "Company, contact name, email and phone are required" },
        { status: 400 }
      );
    }

    if (!privacyAccepted) {
      return NextResponse.json(
        { error: "Privacy notice must be acknowledged" },
        { status: 400 }
      );
    }

    if (!isValidEmail(email)) {
      return NextResponse.json({ error: "Invalid email" }, { status: 400 });
    }

    if (company.length > COMPANY_MAX || contactName.length > NAME_MAX) {
      return NextResponse.json({ error: "Name is too long" }, { status: 400 });
    }
    if (phone.length > PHONE_MAX) {
      return NextResponse.json({ error: "Phone is too long" }, { status: 400 });
    }
    if (message.length > MESSAGE_MAX) {
      return NextResponse.json({ error: "Message is too long" }, { status: 400 });
    }

    const deliveryParsed = parseDelivery(body);
    if (!deliveryParsed.success) {
      const dateInvalid = deliveryParsed.error.issues.some((issue) => issue.path[0] === "desiredDate");
      return NextResponse.json(
        { error: dateInvalid ? "date_in_past" : "invalid" },
        { status: 400 }
      );
    }
    const delivery = deliveryParsed.data;

    if (!items.length) {
      return NextResponse.json(
        { error: "At least one product is required" },
        { status: 400 }
      );
    }
    if (items.length > ITEMS_MAX) {
      return NextResponse.json(
        { error: `At most ${ITEMS_MAX} products per request` },
        { status: 400 }
      );
    }

    if (!countryCode || !currency) {
      return NextResponse.json(
        { error: "Country and currency are required" },
        { status: 400 }
      );
    }

    const [catalog, mapData] = await Promise.all([
      readMarketplaceCurrencies(),
      readMapLocations(),
    ]);
    const market = catalog.countries.find((entry) => entry.code === countryCode);
    if (!market) {
      return NextResponse.json({ error: "Invalid country" }, { status: 400 });
    }
    const allowedCurrencies = new Set([
      ...catalog.currencies,
      ...market.currencies,
      market.defaultCurrency,
    ]);
    if (!allowedCurrencies.has(currency)) {
      return NextResponse.json({ error: "Invalid currency" }, { status: 400 });
    }

    const officeIds = new Set(
      mapData.locations.flatMap((location) =>
        location.offices.map((office) => office.id)
      )
    );
    if (officeId && !officeIds.has(officeId)) {
      return NextResponse.json({ error: "Invalid sales office" }, { status: 400 });
    }

    const ipHash = hashClientIp(clientIpFromRequest(request));
    const limited = await assertFormRateLimit({ type: "quote", email, ipHash });
    if (!limited.ok) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }

    // Never validate items or prices against anything but the live catalog.
    let validated;
    try {
      validated = await validateLines({ items, countryCode, currency, source: "api/shop/rfq" });
    } catch (error) {
      if (error instanceof CmsReadError) return readFailureResponse(error);
      throw error;
    }
    if (!validated.ok) {
      return NextResponse.json({ error: validated.error, sku: validated.sku }, { status: validated.status });
    }
    const validatedItems = validated.lines;

    const { pricedTotal: estimatedTotal, pendingCount, pricing } =
      summarizeQuoteLines(validatedItems);
    // New fields ride in the existing payload JSON and are summarized into the message staff already read.
    const extrasSummary = summarizeRfqExtras(
      delivery,
      validatedItems.filter((line) => line.sample)
    );
    const fullMessage = composeRfqMessage(message, extrasSummary);
    const submissionData = {
      company,
      contactName,
      email,
      phone,
      country: country || market.name,
      countryCode,
      message: fullMessage,
      delivery,
      hasSamples: validatedItems.some((line) => line.sample),
      currency,
      officeId,
      items: validatedItems,
      itemCount: validatedItems.length,
      total: pricing === "quote_only" ? null : estimatedTotal,
      pricing,
      pendingItemCount: pendingCount,
      // freight and coupon stay absent until a provider re-validates them server-side.
      marketingOptIn,
      privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
      acceptedAt: new Date().toISOString(),
      meta: { ipHash, ...sanitizeLeadContext(body.context) },
    };

    let referenceId: string;
    let entry: { id: string; type: "quote"; data: Record<string, unknown>; createdAt: string };
    let orderId: string | null = null;
    if (customer && snapshot) {
      const db = createServiceClient();
      type Created = { order_id: string; submission_id: string; reference: string };
      let created = null as Created | null;
      let lastError = "";
      for (let attempt = 0; attempt < 5 && !created; attempt += 1) {
        const reference = await nextQuoteReference(countryCode);
        const { data, error } = await db.rpc("customer_create_order", {
          p: {
            user_id: customer.user.id,
            company_id: snapshot.company!.id,
            reference,
            currency,
            country_rule_version: COUNTRY_RULE_VERSION,
            contact: { name: contactName, email, phone },
            billing_address: pickAddress(snapshot.addresses, "billing"),
            shipping_address: pickAddress(snapshot.addresses, "shipping"),
            notes: fullMessage,
            submission_data: { ...submissionData, customerId: customer.user.id, companyId: snapshot.company!.id },
            items: validatedItems.map((item) => ({
              sku: item.sku,
              name: item.name,
              quantity: item.quantity,
              unit_price: item.unitPrice,
              currency,
              meta: {
                productId: item.productId,
                variantId: item.variantId,
                variantColor: item.variantColor,
                saleMode: item.saleMode,
                sample: item.sample,
                image: item.image,
              },
            })),
          },
        });
        if (!error) {
          created = data as typeof created;
        } else {
          lastError = error.message ?? "";
          if (/company_not_active/.test(lastError)) {
            return NextResponse.json({ error: "company_blocked" }, { status: 403 });
          }
          if (/forbidden|42501/.test(lastError) || error.code === "42501") {
            return NextResponse.json({ error: "forbidden" }, { status: 403 });
          }
          if (!/duplicate key|23505|unique/i.test(lastError)) throw new Error(lastError);
        }
      }
      const done = created as Created | null;
      if (!done) throw new Error(lastError || "Could not allocate quote reference");
      referenceId = done.reference;
      orderId = done.order_id;
      entry = {
        id: done.submission_id,
        type: "quote",
        data: { ...submissionData, referenceId },
        createdAt: new Date().toISOString(),
      };
      const orderPath = `/account/orders/${orderId}`;
      await enqueueEmail({
        to: email,
        template: "rfqReceived",
        params: { reference: referenceId, path: orderPath },
        locale: customer.profile.locale,
        toUserId: customer.user.id,
        dedupeKey: `rfqReceived:${orderId}`,
      });
      await notifyStaffRfqReceived({ id: orderId, reference: referenceId });
    } else {
      // Dormant anonymous mode: no confirmation e-mail on purpose. rfqReceived deep-links into the
      // account portal (no account here) and mailing an unverified address would allow mail-bombing;
      // staff and the CRM forward below are notified instead. Revisit with a link-less variant if enabled.
      const saved = await addQuoteSubmissionWithReference(countryCode, submissionData);
      referenceId = saved.referenceId;
      entry = saved.entry as unknown as typeof entry;
    }
    try {
      scheduleCrmForward(entry);
    } catch (error) {
      console.error("CRM forward scheduling failed:", error);
    }

    return NextResponse.json({
      referenceId,
      orderId,
      ok: true,
      estimatedTotal: pricing === "quote_only" ? null : estimatedTotal,
      pricing,
      itemCount: validatedItems.length,
    });
  } catch (error) {
    console.error("Failed to process quotation request:", error);
    return NextResponse.json(
      { error: "Failed to process quotation request" },
      { status: 500 }
    );
  }
}
