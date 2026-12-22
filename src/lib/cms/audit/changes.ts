import { deepEqual } from "@/lib/cms/approvals/diff";
import type { AuditChange, AuditChanges } from "@/lib/cms/types";

/** Modules whose edits are recorded in the website change log. */
export const WEBSITE_AUDIT_MODULES = [
  "website",
  "blog",
  "case_studies",
  "careers",
  "media",
  "global_presence",
] as const;

/** Modules shown in the Logs view (website content plus sensitive admin areas). */
export const LOGGED_AUDIT_MODULES = [
  ...WEBSITE_AUDIT_MODULES,
  "customers",
  "payments",
  "users",
  "access_control",
] as const;

export function isWebsiteAuditModule(module: string): boolean {
  return (WEBSITE_AUDIT_MODULES as readonly string[]).includes(module);
}

const SECRET_KEY = /pass(word|wd)?|secret|token|api[-_]?key|authorization|cookie|hash|otp|credential|private[-_]?key|signature|salt|smtp|webhook|bearer|session/i;
const MAX_ENTRIES = 40;
const MAX_SCALAR = 80;
/** Longer strings (rich text, bodies) are summarised by length, never stored. */
const LONG_TEXT = 120;
const MAX_DEPTH = 8;

type Scalar = string | number | boolean | null;

function isObj(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function short(v: unknown): Scalar | undefined {
  if (v === undefined) return undefined;
  if (v === null || typeof v === "number" || typeof v === "boolean") return v;
  if (typeof v === "string") {
    return v.length > MAX_SCALAR ? `${v.slice(0, MAX_SCALAR)}…` : v;
  }
  if (Array.isArray(v)) return `${v.length} items`;
  return "{…}";
}

const MAX_PATH = 200;

function leaf(rawPath: string, before: unknown, after: unknown): AuditChange {
  const path = rawPath.slice(0, MAX_PATH);
  if (rawPath.split(/[.[\]]/).some((seg) => seg && SECRET_KEY.test(seg))) {
    return { path, before: "[redacted]", after: "[redacted]" };
  }
  const bs = typeof before === "string" ? before : "";
  const as = typeof after === "string" ? after : "";
  if (bs.length > LONG_TEXT || as.length > LONG_TEXT || /<\/?[a-z][^>]*>/i.test(bs + as)) {
    return { path, note: `text changed (${bs.length} → ${as.length} chars)` };
  }
  if (Array.isArray(before) || Array.isArray(after)) {
    return {
      path,
      before: Array.isArray(before) ? `${before.length} items` : short(before),
      after: Array.isArray(after) ? `${after.length} items` : short(after),
    };
  }
  return { path, before: short(before), after: short(after) };
}

function walk(before: unknown, after: unknown, path: string, out: AuditChange[], depth: number) {
  if (out.length > MAX_ENTRIES * 4) return;
  if (deepEqual(before, after)) return;
  if (path.split(/[.[\]]/).some((seg) => seg && SECRET_KEY.test(seg))) {
    out.push(leaf(path, before, after));
    return;
  }
  if (isObj(before) && isObj(after) && depth < MAX_DEPTH) {
    for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
      walk(before[k], after[k], path ? `${path}.${k}` : k, out, depth + 1);
    }
    return;
  }
  if (
    Array.isArray(before) &&
    Array.isArray(after) &&
    depth < MAX_DEPTH &&
    [...before, ...after].every((x) => isObj(x) && typeof x.id === "string")
  ) {
    const prev = new Map(before.map((x) => [(x as { id: string }).id, x]));
    const next = new Map(after.map((x) => [(x as { id: string }).id, x]));
    if (prev.size + next.size > 60) {
      out.push({ path, before: `${before.length} items`, after: `${after.length} items` });
      return;
    }
    for (const id of new Set([...prev.keys(), ...next.keys()])) {
      walk(prev.get(id), next.get(id), `${path}[${id}]`, out, depth + 1);
    }
    return;
  }
  if (isObj(before) !== isObj(after) && (isObj(before) || isObj(after))) {
    // Object added/removed: report one entry instead of every leaf.
    out.push({ path: path || "(root)", before: short(before), after: short(after) });
    return;
  }
  out.push(leaf(path || "(root)", before, after));
}

/** Compact, redacted before/after summary: changed paths, counts for lists, no long text. */
export function summarizeAuditChanges(before: unknown, after: unknown): AuditChanges {
  const all: AuditChange[] = [];
  const b = before ?? undefined;
  const a = after ?? undefined;
  if ((b === undefined) !== (a === undefined) && isObj(b ?? a)) {
    // create / delete: show only top-level scalar fields.
    const src = (b ?? a) as Record<string, unknown>;
    for (const [k, v] of Object.entries(src)) {
      if (v === null || v === undefined || typeof v === "object") continue;
      all.push(leaf(k, b === undefined ? undefined : v, a === undefined ? undefined : v));
    }
  } else {
    walk(b, a, "", all, 0);
  }
  return { total: all.length, items: all.slice(0, MAX_ENTRIES) };
}

export function describeChanges(changes: AuditChanges | undefined): string | undefined {
  if (!changes || changes.total === 0) return undefined;
  const paths = changes.items.slice(0, 5).map((c) => c.path).join(", ");
  return `${changes.total} change(s): ${paths}${changes.total > 5 ? ", …" : ""}`;
}
