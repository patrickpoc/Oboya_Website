// Usage: node scripts/backfill-crm.mjs [--send] [--status skipped|failed|pending]
//   (dry-run by default; nothing is sent or updated without --send)
//   [--since ISO] [--until ISO] [--type contact|quote] [--batch 25] [--limit N]
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import {
  buildLeadPayload,
  classifyCrmResponse,
  serializeLeadPayload,
  signLeadBody,
  validateCrmUrl,
  MIN_SECRET_LENGTH,
} from "../src/lib/crm/contract.mjs";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadEnvFile(filename) {
  const filePath = path.join(rootDir, filename);
  if (!existsSync(filePath)) return;
  for (const line of readFileSync(filePath, "utf-8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const sep = trimmed.indexOf("=");
    if (sep === -1) continue;
    const key = trimmed.slice(0, sep).trim();
    if (!process.env[key]) process.env[key] = trimmed.slice(sep + 1).trim();
  }
}
loadEnvFile(".env.local");
loadEnvFile(".env");

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? def : args[i + 1];
};

const dryRun = !flag("send");
const status = opt("status", "skipped");
const type = opt("type");
const since = opt("since");
const until = opt("until");
const batch = Math.max(1, Number(opt("batch", 25)) || 25);
const rawLimit = opt("limit");
const limit = rawLimit === undefined ? Infinity : Number(rawLimit);
const die = (msg) => {
  console.error(msg);
  process.exit(1);
};
if (rawLimit !== undefined && !(Number.isInteger(limit) && limit > 0)) die("--limit must be a positive integer");
for (const [name, v] of [["since", since], ["until", until]]) {
  if (v !== undefined && (!/^\d{4}-\d{2}-\d{2}/.test(v) || Number.isNaN(Date.parse(v)))) die(`--${name} must be an ISO date`);
}
const MAX_ATTEMPTS = 8;

if (!["skipped", "failed", "pending"].includes(status)) {
  console.error("--status must be skipped, failed or pending");
  process.exit(1);
}
if (type && !["contact", "quote"].includes(type)) {
  console.error("--type must be contact or quote");
  process.exit(1);
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const crmUrl = process.env.CRM_INBOUND_URL?.trim();
const secret = process.env.INBOUND_LEADS_SECRET?.trim();
if (!dryRun) {
  if (!validateCrmUrl(crmUrl, process.env.NODE_ENV === "production")) die("CRM_INBOUND_URL must be https (http only for localhost)");
  if ((secret?.length ?? 0) < MIN_SECRET_LENGTH) die(`INBOUND_LEADS_SECRET must be at least ${MIN_SECRET_LENGTH} characters`);
}
const missing = [
  !supabaseUrl && "NEXT_PUBLIC_SUPABASE_URL",
  !serviceKey && "SUPABASE_SERVICE_ROLE_KEY",
  !dryRun && !crmUrl && "CRM_INBOUND_URL",
  !dryRun && !secret && "INBOUND_LEADS_SECRET",
].filter(Boolean);
if (missing.length) {
  console.error(`Missing environment variables: ${missing.join(", ")}`);
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const maskEmail = (e) => String(e ?? "").replace(/^(.).*(@.*)$/, "$1***$2");

async function send(row) {
  const built = buildLeadPayload({
    id: row.id,
    type: row.type,
    data: row.data ?? {},
    createdAt: row.created_at,
  });
  if (!built.ok) {
    return { patch: { crm_sync_status: built.status, crm_last_error: built.reason }, label: built.reason };
  }
  const body = serializeLeadPayload(built.payload);
  const signature = signLeadBody(secret, body, Math.floor(Date.now() / 1000));
  let result;
  try {
    const res = await fetch(crmUrl, {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
      headers: {
        "Content-Type": "application/json",
        "X-Oboya-Signature": signature,
        "Idempotency-Key": row.id,
      },
      body,
    });
    result = res.status;
  } catch (error) {
    result = error?.name === "TimeoutError" ? "timeout" : "network";
  }
  const verdict = classifyCrmResponse(result);
  const label = typeof result === "number" ? `http_${result}` : result;
  const attempts = (status === "failed" ? 0 : (row.crm_sync_attempts ?? 0)) + 1;
  if (verdict === "sent") {
    return {
      patch: { crm_sync_status: "sent", crm_sync_attempts: attempts, crm_synced_at: new Date().toISOString(), crm_last_error: null },
      label: "sent",
    };
  }
  if (verdict === "retry" && attempts < MAX_ATTEMPTS) {
    return { patch: { crm_sync_status: "pending", crm_sync_attempts: attempts, crm_last_error: label }, label };
  }
  const err = verdict === "retry" ? `max_attempts:${label}` : typeof result === "number" && result >= 300 && result < 400 ? `redirect_${result}` : label;
  return { patch: { crm_sync_status: "failed", crm_sync_attempts: attempts, crm_last_error: err.slice(0, 200) }, label: err };
}

const counts = {};
const bump = (k) => (counts[k] = (counts[k] ?? 0) + 1);
let processed = 0;
let cursor = null; // keyset on (created_at, id) so re-marked rows do not reappear

while (processed < limit) {
  let q = supabase
    .from("cms_form_submissions")
    .select("id, type, data, created_at, crm_sync_attempts")
    .eq("crm_sync_status", status)
    .in("type", type ? [type] : ["contact", "quote"])
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(Math.min(batch, limit - processed));
  if (since) q = q.gte("created_at", since);
  if (until) q = q.lte("created_at", until);
  if (cursor) {
    q = q.or(`created_at.gt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.gt.${cursor.id})`);
  }
  const { data, error } = await q;
  if (error) {
    console.error(`Query failed: ${error.code ?? "unknown"}`);
    process.exit(1);
  }
  if (!data?.length) break;

  for (const row of data) {
    processed++;
    cursor = { createdAt: row.created_at, id: row.id };
    if (row.data?.redacted === true) {
      bump("ignored_redacted");
      continue;
    }
    if (dryRun) {
      const built = buildLeadPayload({ id: row.id, type: row.type, data: row.data ?? {}, createdAt: row.created_at });
      const bytes = built.ok ? Buffer.byteLength(serializeLeadPayload(built.payload)) : 0;
      const outcome = built.ok ? "would_send" : `${built.status}:${built.reason}`;
      console.log(`${row.id} ${row.type} ${bytes}B ${outcome} ${maskEmail(row.data?.email)}`);
      bump(outcome);
      continue;
    }
    const { patch, label } = await send(row);
    const { error: upErr } = await supabase
      .from("cms_form_submissions")
      .update(patch)
      .eq("id", row.id)
      .neq("crm_sync_status", "sent");
    if (upErr) console.warn(`${row.id} status update failed: ${upErr.code ?? "unknown"}`);
    console.log(`${row.id} ${row.type} ${label}`);
    bump(label);
  }
}

console.log(`${dryRun ? "Dry run" : "Done"}: ${processed} rows`, counts);
