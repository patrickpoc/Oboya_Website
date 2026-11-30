export const MAX_BODY_BYTES: number;
export type LeadPayload = object;
export type BuildLeadResult =
  | { ok: true; payload: LeadPayload }
  | { ok: false; status: "skipped" | "failed"; reason: string };
export function buildLeadPayload(submission: {
  type: string;
  data: Record<string, unknown>;
  createdAt: string;
}): BuildLeadResult;
export function serializeLeadPayload(payload: LeadPayload): string;
export function signLeadBody(secret: string, rawBody: string, unixSeconds: number): string;
export function classifyCrmResponse(
  result: number | "network" | "timeout"
): "sent" | "retry" | "failed";
export const MIN_SECRET_LENGTH: number;
export function validateCrmUrl(raw: string | undefined | null, isProd: boolean): URL | null;
