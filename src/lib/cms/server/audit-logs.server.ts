import "server-only";

import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { AuditChanges, AuditLogEntry, AuditModule, CmsUser } from "@/lib/cms/types";
import { LOGGED_AUDIT_MODULES, describeChanges, summarizeAuditChanges } from "@/lib/cms/audit/changes";
import {
  addAuditLog as addMemory,
  getAuditLogs,
  replaceAuditLogsCache,
} from "@/lib/cms/repositories/users-repository";
import { writeLocalJsonFile } from "@/lib/cms/server/local-fs.server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import {
  createServiceClient,
  isServiceRoleConfigured,
} from "@/lib/supabase/admin";

const AUDIT_FILE = path.join(process.cwd(), "data", "cms", "audit-logs.json");

type AuditRow = {
  id: string;
  user_id: string | null;
  user_name: string;
  action: string;
  module: string;
  resource_id: string | null;
  details: string | null;
  created_at: string;
  user_email: string | null;
  entity_type: string | null;
  entity_label: string | null;
  changes: AuditChanges | null;
};

const COLUMNS =
  "id, user_id, user_name, action, module, resource_id, details, created_at, user_email, entity_type, entity_label, changes";

function rowToEntry(row: AuditRow): AuditLogEntry {
  return {
    id: row.id,
    userId: row.user_id ?? "",
    userName: row.user_name,
    action: row.action,
    module: row.module as AuditLogEntry["module"],
    resourceId: row.resource_id ?? undefined,
    details: row.details ?? undefined,
    createdAt: row.created_at,
    userEmail: row.user_email ?? undefined,
    entityType: row.entity_type ?? undefined,
    entityLabel: row.entity_label ?? undefined,
    changes: row.changes ?? undefined,
  };
}

export async function readAuditLogsDurable(): Promise<AuditLogEntry[]> {
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("cms_audit_logs")
      .select(COLUMNS)
      .order("created_at", { ascending: false })
      .limit(500);

    if (error) throw new Error(error.message);
    const entries = ((data as AuditRow[] | null) ?? []).map(rowToEntry);
    replaceAuditLogsCache(entries);
    return entries;
  }

  try {
    const raw = await readFile(AUDIT_FILE, "utf-8");
    const parsed = JSON.parse(raw) as AuditLogEntry[];
    if (Array.isArray(parsed)) {
      replaceAuditLogsCache(parsed);
    }
  } catch {
    /* seed cache */
  }

  return getAuditLogs();
}

export async function addAuditLogDurable(
  entry: Omit<AuditLogEntry, "id" | "createdAt">
): Promise<AuditLogEntry> {
  if (isSupabaseConfigured()) {
    // Writes use the service role only: no authenticated INSERT policy exists.
    if (!isServiceRoleConfigured()) {
      console.warn("Audit log skipped: service role is not configured.");
      return { ...entry, id: "skipped", createdAt: new Date().toISOString() };
    }
    const client = createServiceClient();
    const id = randomUUID();
    const createdAt = new Date().toISOString();
    const legacy = {
      id,
      user_id: entry.userId || null,
      user_name: entry.userName,
      action: entry.action,
      module: entry.module,
      resource_id: entry.resourceId ?? null,
      details: entry.details ?? null,
      created_at: createdAt,
    };
    let { error } = await client.from("cms_audit_logs").insert({
      ...legacy,
      user_email: entry.userEmail ?? null,
      entity_type: entry.entityType ?? null,
      entity_label: entry.entityLabel ?? null,
      changes: entry.changes ?? null,
    });
    // Migration not applied yet (missing columns): keep the legacy entry.
    if (error && (error.code === "PGRST204" || error.code === "42703")) {
      ({ error } = await client.from("cms_audit_logs").insert(legacy));
    }
    if (error) throw new Error(error.message);
    const log: AuditLogEntry = { ...entry, id, createdAt };
    replaceAuditLogsCache([log, ...getAuditLogs().filter((e) => e.id !== id)]);
    return log;
  }

  const log = addMemory(entry);
  await writeLocalJsonFile(AUDIT_FILE, getAuditLogs());
  return log;
}

export type AuditChangeInput = {
  user: Pick<CmsUser, "id" | "name"> & { email?: string };
  module: AuditModule;
  entityType: string;
  entityId?: string;
  /** Human label, e.g. the case study title. */
  label?: string;
  /** create | update | delete | publish | import | export | approval.* ... */
  action: string;
  before?: unknown;
  after?: unknown;
  /** Precomputed changes (skips diffing). */
  changes?: AuditChanges;
  details?: string;
};

/**
 * Records one website change. Best effort: never throws, so it can never break
 * the write it describes. Values are redacted/truncated by `summarizeAuditChanges`.
 */
export async function auditChange(input: AuditChangeInput): Promise<boolean> {
  try {
    const changes =
      input.changes ??
      (input.before !== undefined || input.after !== undefined
        ? summarizeAuditChanges(input.before, input.after)
        : undefined);
    const saved = await addAuditLogDurable({
      userId: input.user.id,
      userName: input.user.name,
      userEmail: input.user.email,
      action: input.action,
      module: input.module,
      resourceId: input.entityId,
      entityType: input.entityType,
      entityLabel: input.label?.slice(0, 200),
      changes,
      details: (input.details ?? describeChanges(changes))?.slice(0, 500),
    });
    return saved.id !== "skipped";
  } catch (error) {
    console.error("Audit log failed:", error instanceof Error ? error.message : error);
    return false;
  }
}

export type AuditQuery = {
  page?: number;
  pageSize?: number;
  userId?: string;
  module?: string;
  action?: string;
  from?: string;
  to?: string;
  q?: string;
};

export type AuditPage = {
  items: AuditLogEntry[];
  total: number;
  page: number;
  pageSize: number;
  users: { id: string; name: string; email?: string }[];
};

/** Strip PostgREST filter metacharacters from free text. */
function cleanSearch(q: string) {
  return q.replace(/[,()%*\\:"']/g, " ").trim().slice(0, 80);
}

function dayStart(d: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T00:00:00.000Z` : d;
}
function dayEnd(d: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T23:59:59.999Z` : d;
}

export async function queryAuditLogs(query: AuditQuery): Promise<AuditPage> {
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));
  const page = Math.max(1, query.page ?? 1);
  const q = query.q ? cleanSearch(query.q) : "";
  const offset = (page - 1) * pageSize;

  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    let req = supabase
      .from("cms_audit_logs")
      .select(COLUMNS, { count: "exact" })
      .order("created_at", { ascending: false });
    if (query.userId) req = req.eq("user_id", query.userId);
    // The Logs view covers website content and sensitive admin modules.
    req = query.module
      ? req.eq("module", query.module)
      : req.in("module", [...LOGGED_AUDIT_MODULES]);
    if (query.action) req = req.eq("action", query.action);
    if (query.from) req = req.gte("created_at", dayStart(query.from));
    if (query.to) req = req.lte("created_at", dayEnd(query.to));
    if (q) {
      const p = `%${q}%`;
      req = req.or(
        `entity_label.ilike.${p},details.ilike.${p},user_name.ilike.${p},user_email.ilike.${p},resource_id.ilike.${p}`
      );
    }
    const { data, error, count } = await req.range(offset, offset + pageSize - 1);
    if (error) throw new Error(error.message);
    const items = ((data as AuditRow[] | null) ?? []).map(rowToEntry);
    const { data: who } = await supabase
      .from("cms_audit_logs")
      .select("user_id, user_name, user_email")
      .not("user_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(1000);
    const seen = new Map<string, { id: string; name: string; email?: string }>();
    for (const r of (who as Pick<AuditRow, "user_id" | "user_name" | "user_email">[] | null) ?? []) {
      if (r.user_id && !seen.has(r.user_id)) {
        seen.set(r.user_id, { id: r.user_id, name: r.user_name, email: r.user_email ?? undefined });
      }
    }
    return { items, total: count ?? items.length, page, pageSize, users: [...seen.values()] };
  }

  const all = await readAuditLogsDurable();
  const needle = q.toLowerCase();
  const filtered = all.filter((e) => {
    if (query.userId && e.userId !== query.userId) return false;
    if (query.module ? e.module !== query.module : !(LOGGED_AUDIT_MODULES as readonly string[]).includes(e.module)) return false;
    if (query.action && e.action !== query.action) return false;
    if (query.from && e.createdAt < dayStart(query.from)) return false;
    if (query.to && e.createdAt > dayEnd(query.to)) return false;
    if (
      needle &&
      ![e.entityLabel, e.details, e.userName, e.userEmail, e.resourceId].some((v) =>
        v?.toLowerCase().includes(needle)
      )
    )
      return false;
    return true;
  });
  const users = new Map<string, { id: string; name: string; email?: string }>();
  for (const e of all) if (e.userId && !users.has(e.userId)) users.set(e.userId, { id: e.userId, name: e.userName, email: e.userEmail });
  return {
    items: filtered.slice(offset, offset + pageSize),
    total: filtered.length,
    page,
    pageSize,
    users: [...users.values()],
  };
}
