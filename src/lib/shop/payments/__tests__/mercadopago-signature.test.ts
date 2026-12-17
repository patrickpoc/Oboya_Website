import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { signMercadoPagoManifest, verifyMercadoPagoSignature } from "../mercadopago-signature";

const secret = "s3cret";
const now = 1_800_000_000;
const ts = String(now * 1000);
const base = { requestId: "req-1", dataId: "123456", secret, nowSeconds: now };

describe("verifyMercadoPagoSignature", () => {
  it("accepts a valid signature (ts in ms)", () => {
    const signatureHeader = signMercadoPagoManifest(secret, "123456", "req-1", ts);
    expect(verifyMercadoPagoSignature({ ...base, signatureHeader })).toEqual({ ok: true });
  });

  it("accepts ts in seconds", () => {
    const signatureHeader = signMercadoPagoManifest(secret, "123456", "req-1", String(now));
    expect(verifyMercadoPagoSignature({ ...base, signatureHeader }).ok).toBe(true);
  });

  it("rejects a wrong secret, id or request id", () => {
    const signatureHeader = signMercadoPagoManifest("other", "123456", "req-1", ts);
    expect(verifyMercadoPagoSignature({ ...base, signatureHeader })).toEqual({ ok: false, reason: "mismatch" });
    const good = signMercadoPagoManifest(secret, "123456", "req-1", ts);
    expect(verifyMercadoPagoSignature({ ...base, signatureHeader: good, dataId: "999" }).ok).toBe(false);
    expect(verifyMercadoPagoSignature({ ...base, signatureHeader: good, requestId: "req-2" }).ok).toBe(false);
  });

  it("rejects ts outside the 5 minute window", () => {
    const old = String((now - 301) * 1000);
    const signatureHeader = signMercadoPagoManifest(secret, "123456", "req-1", old);
    expect(verifyMercadoPagoSignature({ ...base, signatureHeader })).toEqual({ ok: false, reason: "stale" });
    const future = String((now + 301) * 1000);
    expect(verifyMercadoPagoSignature({ ...base, signatureHeader: signMercadoPagoManifest(secret, "123456", "req-1", future) }).ok).toBe(false);
  });

  it("rejects missing, malformed and non-hex headers", () => {
    expect(verifyMercadoPagoSignature({ ...base, signatureHeader: null })).toEqual({ ok: false, reason: "missing" });
    expect(verifyMercadoPagoSignature({ ...base, signatureHeader: "garbage" })).toEqual({ ok: false, reason: "malformed" });
    expect(verifyMercadoPagoSignature({ ...base, signatureHeader: `ts=${ts},v1=${"z".repeat(64)}` })).toEqual({ ok: false, reason: "malformed" });
    expect(verifyMercadoPagoSignature({ ...base, signatureHeader: `ts=${ts},v1=abcd` }).ok).toBe(false);
  });

  it("tries an alphanumeric data.id as received, then lowercased", () => {
    const received = signMercadoPagoManifest(secret, "ABC123", "req-1", ts);
    const lowered = signMercadoPagoManifest(secret, "abc123", "req-1", ts);
    expect(verifyMercadoPagoSignature({ ...base, dataId: "ABC123", signatureHeader: received }).ok).toBe(true);
    expect(verifyMercadoPagoSignature({ ...base, dataId: "ABC123", signatureHeader: lowered }).ok).toBe(true);
  });

  it("omits missing manifest pairs", () => {
    const v1 = createHmac("sha256", secret).update(`ts:${ts};`).digest("hex");
    expect(verifyMercadoPagoSignature({ ...base, dataId: null, requestId: null, signatureHeader: `ts=${ts},v1=${v1}` }).ok).toBe(true);
  });
});
