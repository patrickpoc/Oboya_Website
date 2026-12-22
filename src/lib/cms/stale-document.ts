export const STALE_DOCUMENT_ERROR = "stale_document";

/** Pulls the client's `baseUpdatedAt` out of a settings body (never persisted). */
export function splitBaseUpdatedAt<T>(input: T): { baseUpdatedAt: string | undefined; body: T } {
  if (!input || typeof input !== "object" || !("baseUpdatedAt" in input)) {
    return { baseUpdatedAt: undefined, body: input };
  }
  const { baseUpdatedAt, ...rest } = input as T & { baseUpdatedAt?: unknown };
  return {
    baseUpdatedAt: typeof baseUpdatedAt === "string" ? baseUpdatedAt : undefined,
    body: rest as T,
  };
}

/** Stale when the stored document carries an updatedAt different from the one the editor loaded. */
export function isStaleDocument(baseUpdatedAt: string, current: unknown): boolean {
  const cur = (current as { updatedAt?: unknown } | null)?.updatedAt;
  return typeof cur === "string" && cur !== "" && cur !== baseUpdatedAt;
}

/** Client: on a 409 stale_document response, show a Reload toast and keep local edits. */
export function isStaleResponse(res: { status: number }, data: unknown): boolean {
  return res.status === 409 && (data as { error?: string } | null)?.error === STALE_DOCUMENT_ERROR;
}
