import { createHmac, timingSafeEqual } from "node:crypto";

export const SIGNATURE_TOLERANCE_SECONDS = 300;

/** Parses `t=<unix>,v1=<64 hex>`; anything else is null. */
export function parseSignatureHeader(header: string | null | undefined): { t: number; v1: string } | null {
  if (!header) return null;
  const match = /^t=(\d{1,12}),v1=([0-9a-f]{64})$/.exec(header);
  if (!match) return null;
  return { t: Number(match[1]), v1: match[2] };
}

/** Hex HMAC-SHA256 over `${t}.GET.${pathname}${search}` (search keeps its leading "?", empty when none). */
export function signCatalogRequest(secret: string, pathnameAndSearch: string, unixSeconds: number): string {
  const sig = createHmac("sha256", secret).update(`${unixSeconds}.GET.${pathnameAndSearch}`).digest("hex");
  return `t=${unixSeconds},v1=${sig}`;
}

export function verifyCatalogSignature(input: {
  header: string | null | undefined;
  secret: string;
  pathname: string;
  search: string;
  nowSeconds: number;
}): boolean {
  const parsed = parseSignatureHeader(input.header);
  if (!parsed) return false;
  if (Math.abs(input.nowSeconds - parsed.t) > SIGNATURE_TOLERANCE_SECONDS) return false;
  const expected = Buffer.from(
    createHmac("sha256", input.secret).update(`${parsed.t}.GET.${input.pathname}${input.search}`).digest("hex"),
    "hex"
  );
  const received = Buffer.from(parsed.v1, "hex");
  if (expected.length !== received.length) return false;
  return timingSafeEqual(expected, received);
}
