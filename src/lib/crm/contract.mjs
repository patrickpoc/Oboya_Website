// Pure ESM (node:crypto only) shared by the server forwarder and scripts/backfill-crm.mjs.
// Never reads process.env; the secret is passed in by the caller.
import { createHmac } from "node:crypto";

export const MAX_BODY_BYTES = 65536;
const MAX_ITEMS = 50;

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const str = (v) => (typeof v === "string" ? v.trim() : "");
const fail = (reason) => ({ ok: false, status: "failed", reason });
const skip = (reason) => ({ ok: false, status: "skipped", reason });

export const MIN_SECRET_LENGTH = 32;

const strOrNull = (v) => (typeof v === "string" || typeof v === "number" ? String(v).trim() || null : null);
const numOrNull = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** https only; http only for localhost/127.0.0.1 outside production. Returns URL or null. */
export function validateCrmUrl(raw, isProd) {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol === "https:") return url;
    if (url.protocol === "http:" && !isProd && (url.hostname === "localhost" || url.hostname === "127.0.0.1")) return url;
  } catch {
    // invalid
  }
  return null;
}

function normalizeLocale(raw) {
  const value = str(raw).toLowerCase();
  if (value.startsWith("pt")) return "pt-BR";
  if (value.startsWith("zh")) return "zh-CN";
  if (value.startsWith("es")) return "es";
  return "en";
}

function normalizeDate(value) {
  const d = new Date(value);
  if (!value || Number.isNaN(d.getTime())) return null;
  return d.toISOString().replace(/Z$/, "+00:00");
}

function buildItems(rawItems) {
  if (!Array.isArray(rawItems) || rawItems.length < 1 || rawItems.length > MAX_ITEMS) {
    return { error: "items" };
  }
  const items = [];
  for (const raw of rawItems) {
    if (!isObj(raw)) return { error: "items" };
    const sku = str(raw.sku);
    const quantity = raw.quantity;
    if (!sku) return { error: "items.sku" };
    if (!Number.isInteger(quantity) || quantity < 1) return { error: "items.quantity" };
    const name = str(raw.name);
    const productId = str(raw.productId);
    const saleMode = str(raw.saleMode);
    const variantId = strOrNull(raw.variantId);
    const variantName = strOrNull(raw.variantName);
    const item = {};
    if (productId) item.productId = productId;
    if (variantId) item.variantId = variantId;
    if (variantName) item.variantName = variantName;
    item.sku = sku;
    if (name) item.name = name;
    item.quantity = quantity;
    if (saleMode) item.saleMode = saleMode;
    item.unitPrice = numOrNull(raw.unitPrice);
    item.lineTotal = numOrNull(raw.lineTotal);
    items.push(item);
  }
  return { items };
}

/** @returns {{ok:true,payload:object}|{ok:false,status:"skipped"|"failed",reason:string}} */
export function buildLeadPayload(submission) {
  const data = submission?.data;
  if (!isObj(data) || data.redacted === true) return skip("redacted");
  const type = submission.type;
  if (type !== "contact" && type !== "quote") return skip("unsupported_type");
  if (!str(data.privacyNoticeVersion) || !str(data.acceptedAt)) return fail("privacy_not_recorded");

  const email = str(data.email);
  if (!email) return fail("local_validation:email");
  const submittedAt = normalizeDate(submission.createdAt);
  if (!submittedAt) return fail("local_validation:submittedAt");

  const common = {
    type,
    email,
    privacyAccepted: true,
    marketingOptIn: data.marketingOptIn === true,
    locale: normalizeLocale(isObj(data.meta) ? data.meta.locale : undefined),
    submittedAt,
  };

  let payload;
  if (type === "contact") {
    const countryCode = str(data.countryCode);
    for (const key of ["firstName", "lastName", "subject", "message"]) {
      if (!str(data[key])) return fail(`local_validation:${key}`);
    }
    if (!countryCode) return fail("local_validation:countryCode");
    const phone = str(data.phone);
    const company = str(data.company);
    payload = {
      type,
      firstName: str(data.firstName),
      lastName: str(data.lastName),
      email,
      ...(phone ? { phone } : {}),
      countryCode,
      countryName: str(data.countryName) || countryCode,
      ...(company ? { company } : {}),
      subject: str(data.subject),
      message: str(data.message),
      privacyAccepted: common.privacyAccepted,
      marketingOptIn: common.marketingOptIn,
      locale: common.locale,
      submittedAt,
    };
  } else {
    for (const key of ["referenceId", "company", "contactName", "phone", "country", "countryCode", "currency", "pricing"]) {
      if (!str(data[key])) return fail(`local_validation:${key}`);
    }
    const { items, error } = buildItems(data.items);
    if (error) return fail(`local_validation:${error}`);
    payload = {
      type,
      referenceId: str(data.referenceId),
      company: str(data.company),
      contactName: str(data.contactName),
      email,
      phone: str(data.phone),
      country: str(data.country),
      countryCode: str(data.countryCode),
      message: str(data.message),
      currency: str(data.currency),
      officeId: strOrNull(data.officeId),
      items,
      total: numOrNull(data.total),
      pricing: str(data.pricing),
      privacyAccepted: common.privacyAccepted,
      marketingOptIn: common.marketingOptIn,
      locale: common.locale,
      submittedAt,
    };
  }

  if (Buffer.byteLength(serializeLeadPayload(payload), "utf8") > MAX_BODY_BYTES) {
    return fail("payload_too_large");
  }
  return { ok: true, payload };
}

/** Key order is fixed by buildLeadPayload, so retries send byte-identical bodies. */
export function serializeLeadPayload(payload) {
  return JSON.stringify(payload);
}

export function signLeadBody(secret, rawBody, unixSeconds) {
  const v1 = createHmac("sha256", secret).update(`${unixSeconds}.${rawBody}`).digest("hex");
  return `t=${unixSeconds},v1=${v1}`;
}

/** @returns {"sent"|"retry"|"failed"} 429 is transient (D8). */
export function classifyCrmResponse(result) {
  if (result === "network" || result === "timeout") return "retry";
  if (typeof result !== "number") return "failed";
  if (result >= 200 && result < 300) return "sent";
  if (result === 429 || result >= 500) return "retry";
  return "failed";
}
