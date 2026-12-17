import { createHmac, timingSafeEqual } from "node:crypto";

export const MP_SIGNATURE_TOLERANCE_SECONDS = 300;

export type MpSignatureResult = { ok: true } | { ok: false; reason: "missing" | "malformed" | "stale" | "mismatch" };

function parseHeader(header: string): { ts: string; v1: string } | null {
  let ts = "";
  let v1 = "";
  for (const part of header.split(",")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key === "ts") ts = value;
    else if (key === "v1") v1 = value;
  }
  return /^\d{1,16}$/.test(ts) && /^[0-9a-f]{64}$/i.test(v1) ? { ts, v1: v1.toLowerCase() } : null;
}

/** MP sends ts in milliseconds; accept seconds too. */
function tsSeconds(ts: string): number {
  const n = Number(ts);
  return n > 1e11 ? n / 1000 : n;
}

function manifest(dataId: string | null, requestId: string | null, ts: string): string {
  // Missing pairs are omitted from the manifest.
  return `${dataId ? `id:${dataId};` : ""}${requestId ? `request-id:${requestId};` : ""}ts:${ts};`;
}

/**
 * x-signature: `ts=<ts>,v1=<hex>`; v1 = HMAC-SHA256(secret, "id:<data.id>;request-id:<x-request-id>;ts:<ts>;").
 * data.id is tried as received, then lowercased (the lowercase rule is not confirmed in the live docs).
 */
export function verifyMercadoPagoSignature(input: {
  signatureHeader: string | null | undefined;
  requestId: string | null | undefined;
  dataId: string | null | undefined;
  secret: string;
  nowSeconds: number;
  toleranceSeconds?: number;
}): MpSignatureResult {
  if (!input.signatureHeader || !input.secret) return { ok: false, reason: "missing" };
  const parsed = parseHeader(input.signatureHeader);
  if (!parsed) return { ok: false, reason: "malformed" };
  const tolerance = input.toleranceSeconds ?? MP_SIGNATURE_TOLERANCE_SECONDS;
  if (Math.abs(input.nowSeconds - tsSeconds(parsed.ts)) > tolerance) return { ok: false, reason: "stale" };

  const received = Buffer.from(parsed.v1, "hex");
  const candidates = new Set<string | null>([input.dataId ?? null]);
  if (input.dataId) candidates.add(input.dataId.toLowerCase());
  for (const id of candidates) {
    const expected = createHmac("sha256", input.secret).update(manifest(id, input.requestId ?? null, parsed.ts)).digest();
    if (expected.length === received.length && timingSafeEqual(expected, received)) return { ok: true };
  }
  return { ok: false, reason: "mismatch" };
}

/** Test/helper: builds a valid header for a manifest. */
export function signMercadoPagoManifest(secret: string, dataId: string, requestId: string, ts: string): string {
  const v1 = createHmac("sha256", secret).update(manifest(dataId, requestId, ts)).digest("hex");
  return `ts=${ts},v1=${v1}`;
}
