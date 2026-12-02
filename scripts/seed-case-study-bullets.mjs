/**
 * Sets `resultBullets` on existing case studies from data/case-study-bullets.json.
 *
 *   node scripts/seed-case-study-bullets.mjs                              dry run (default, writes nothing)
 *   node scripts/seed-case-study-bullets.mjs --send --project-ref <ref>   writes to Supabase
 *   --file <path>                                                          alternative JSON file
 *
 * JSON: { "<id or slug>": { "en": [...], "pt-BR": [...], "es": [...], "zh-CN": [...] } }
 * Only resultBullets of matching studies changes. Idempotent. Backup is written before the write,
 * and the write is refused if the document changed since it was read.
 * Reads NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY from .env.local (never printed).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { planBulletUpdates } from "./case-study-bullets-plan.mjs";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DOC_ID = "case-studies";

const argv = process.argv.slice(2);
const send = argv.includes("--send");
const argValue = (flag) => {
  const i = argv.indexOf(flag);
  return i >= 0 ? argv[i + 1] : undefined;
};
const projectRef = argValue("--project-ref");
const dataPath = path.resolve(rootDir, argValue("--file") ?? "data/case-study-bullets.json");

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

if (!existsSync(dataPath)) {
  console.error(`Data file not found: ${path.relative(rootDir, dataPath)}`);
  process.exit(1);
}
const mapping = JSON.parse(readFileSync(dataPath, "utf-8"));
if (!mapping || typeof mapping !== "object" || Array.isArray(mapping)) {
  console.error("The data file must be a JSON object keyed by case study id or slug.");
  process.exit(1);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const hasEnv = Boolean(url && serviceKey);
const envRef = url ? new URL(url).hostname.split(".")[0] : null;

if (send) {
  if (!hasEnv) {
    console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY (.env.local).");
    process.exit(1);
  }
  if (!projectRef || projectRef !== envRef) {
    console.error(`--send needs --project-ref matching the target project (target: ${envRef}). Nothing written.`);
    process.exit(1);
  }
}
if (!hasEnv) {
  console.log("No database env: nothing to plan against. Dry run ends here.");
  process.exit(0);
}

const supabase = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const { data: doc, error } = await supabase.from("cms_documents").select("data, updated_at").eq("id", DOC_ID).maybeSingle();
if (error) {
  console.error(`Could not read ${DOC_ID}: ${error.message}`);
  process.exit(1);
}
if (!doc || !Array.isArray(doc.data)) {
  // The site falls back to code defaults when the row is missing; writing only bullets would hide them.
  console.error("The case-studies document does not exist yet (or is malformed). Open /admin/case-studies and save once, then re-run.");
  process.exit(1);
}

console.log(`${send ? "SEND" : "DRY RUN"} · project: ${envRef} · file: ${path.relative(rootDir, dataPath)}`);
const { next, rows } = planBulletUpdates(doc.data, mapping);
rows.forEach((r, i) => console.log(`${String(i + 1).padStart(2)}. [${r.action}] ${r.key}${r.note ? ` · ${r.note}` : ""}`));
const toUpdate = rows.filter((r) => r.action === "update").length;
console.log(`\n${toUpdate} to update, ${rows.filter((r) => r.action === "unchanged").length} unchanged, ${rows.filter((r) => r.action === "not-found").length} not found, ${rows.filter((r) => r.action === "invalid").length} invalid.`);

if (!send) {
  console.log("Dry run only. Nothing was written. Re-run with --send --project-ref <ref> to apply.");
  process.exit(0);
}
if (rows.some((r) => r.action === "invalid" || r.action === "not-found")) {
  console.error("Fix the invalid/not-found keys first. Nothing written.");
  process.exit(1);
}
if (!toUpdate) {
  console.log("Nothing to do.");
  process.exit(0);
}

const backupPath = path.join(tmpdir(), `case-studies-backup-${Date.now()}.json`);
writeFileSync(backupPath, JSON.stringify(doc, null, 2), { mode: 0o600 });
console.log(`Backup of the previous document: ${backupPath}`);

const { data: written, error: wErr } = await supabase
  .from("cms_documents")
  .update({ data: next, updated_at: new Date().toISOString() })
  .eq("id", DOC_ID)
  .eq("updated_at", doc.updated_at)
  .select("id");
if (wErr) {
  console.error(`Could not write ${DOC_ID}: ${wErr.message}`);
  process.exit(1);
}
if (!written?.length) {
  console.error(`${DOC_ID} changed while the script ran. Aborted without writing; re-run.`);
  process.exit(1);
}
console.log(`Updated ${toUpdate} case stud${toUpdate === 1 ? "y" : "ies"}. Saving any case study in the admin refreshes public pages.`);
