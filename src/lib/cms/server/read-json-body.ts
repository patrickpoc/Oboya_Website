import "server-only";

import { NextResponse } from "next/server";
import { z } from "zod";
import { readBoundedJson } from "@/lib/security/public-request";

const objectSchema = z.record(z.string(), z.unknown());

/**
 * Bounded JSON body that must be a plain object. Call only after the auth guard.
 * Field-level shape stays with the document sanitizers/appliers.
 */
export async function readJsonObject(
  request: Request,
  maxBytes = 2 * 1024 * 1024
): Promise<{ body: Record<string, unknown> } | { response: NextResponse }> {
  const raw = await readBoundedJson(request, maxBytes);
  if (!raw.ok) {
    return { response: NextResponse.json({ error: "Invalid request" }, { status: raw.status }) };
  }
  const parsed = objectSchema.safeParse(raw.body);
  if (!parsed.success) {
    return { response: NextResponse.json({ error: "Invalid request" }, { status: 400 }) };
  }
  return { body: parsed.data };
}
