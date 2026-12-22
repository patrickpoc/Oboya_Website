import { NextResponse } from "next/server";
import { z } from "zod";
import { auditChange, queryAuditLogs } from "@/lib/cms/server/audit-logs.server";
import { cmsGuardSuperAdmin } from "@/lib/cms/server/require-cms-auth";
import { publicApiError } from "@/lib/security/public-error";

const MODULES = [
  "dashboard", "website", "marketplace", "global_presence", "case_studies", "blog",
  "careers", "media", "forms", "customers", "payments", "users", "access_control", "settings",
  "analytics", "audit_logs",
] as const;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const getSchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  userId: z.string().uuid().optional(),
  module: z.enum(MODULES).optional(),
  action: z.string().min(1).max(80).optional(),
  from: day.optional(),
  to: day.optional(),
  q: z.string().max(80).optional(),
});

const postSchema = z.object({
  action: z.string().min(1).max(80),
  module: z.enum(MODULES),
  resourceId: z.string().max(200).optional(),
  entityLabel: z.string().max(200).optional(),
  details: z.string().max(500).optional(),
});

const bad = () => NextResponse.json({ error: "Invalid request" }, { status: 400 });

/** The change log is visible to super admins only (403 otherwise). */
export async function GET(request: Request) {
  const auth = await cmsGuardSuperAdmin();
  if ("response" in auth) return auth.response;
  const raw = Object.fromEntries(
    [...new URL(request.url).searchParams].filter(([, v]) => v !== "")
  );
  const parsed = getSchema.safeParse(raw);
  if (!parsed.success) return bad();
  try {
    return NextResponse.json(await queryAuditLogs(parsed.data));
  } catch (error) {
    return publicApiError(error, "Failed to load logs");
  }
}

/** Manual entries (super admin only); authorship is always the caller. */
export async function POST(request: Request) {
  const auth = await cmsGuardSuperAdmin();
  if ("response" in auth) return auth.response;
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return bad();
  }
  const parsed = postSchema.safeParse(json);
  if (!parsed.success) return bad();
  const { action, module, resourceId, entityLabel, details } = parsed.data;
  const written = await auditChange({
    user: auth.user,
    module,
    entityType: "manual",
    entityId: resourceId,
    label: entityLabel,
    action: `manual.${action}`.slice(0, 80),
    details,
  });
  if (!written) return NextResponse.json({ error: "Not recorded" }, { status: 503 });
  return NextResponse.json({ ok: true }, { status: 201 });
}
