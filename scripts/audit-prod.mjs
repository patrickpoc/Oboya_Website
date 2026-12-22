#!/usr/bin/env node
/**
 * `npm audit --omit=dev` gate: fails on high/critical advisories except the allowlisted GHSA ids below.
 * xlsx (SheetJS 0.18.5) has no fixed release on npm; it is only used server-side by admin-only import/export.
 * Review this list whenever dependencies change.
 */
import { spawnSync } from "node:child_process";

const ALLOW = new Set(["GHSA-4r6h-8v6p-xvw6", "GHSA-5pgg-2g8v-p4x9"]); // xlsx: prototype pollution, ReDoS

const run = spawnSync("npm", ["audit", "--omit=dev", "--json"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
let report;
try { report = JSON.parse(run.stdout); } catch { console.error("npm audit produced no JSON"); process.exit(1); }

const bad = [];
for (const [name, v] of Object.entries(report.vulnerabilities ?? {})) {
  if (v.severity !== "high" && v.severity !== "critical") continue;
  const direct = v.via.filter((x) => typeof x === "object");
  // Transitive-only entries (via is a package name) are reported through their source package.
  if (direct.length === 0) continue;
  const open = direct.filter((x) => !ALLOW.has(String(x.url ?? "").split("/").pop()));
  if (open.length) bad.push(`${name} (${v.severity}): ${open.map((x) => x.url).join(", ")}`);
}
if (bad.length) {
  console.error("High/critical advisories not on the allowlist:\n" + bad.join("\n"));
  process.exit(1);
}
console.log("npm audit: no non-allowlisted high/critical advisories.");
