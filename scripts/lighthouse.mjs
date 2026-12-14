#!/usr/bin/env node
/**
 * Lighthouse perf budget for key public routes (budgets: docs/perf-budget.md).
 *
 *   npm run lighthouse                         # against http://localhost:3001 (run `npm run build && npm start -p 3001` first)
 *   BASE_URL=https://staging.example npm run lighthouse
 *   FORM_FACTOR=desktop npm run lighthouse     # default: mobile
 *   SHOP_CATEGORY=/en/shop/c/pots SHOP_PDP=/en/shop/products/ABC npm run lighthouse
 *
 * Use a production build; `next dev` scores are not representative.
 * Needs Chrome. Lighthouse runs through `npx` (no project dependency). Exits 1 if a budget is missed.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";

const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const formFactor = process.env.FORM_FACTOR === "desktop" ? "desktop" : "mobile";
const routes = {
  home: "/en",
  solutions: "/en/solutions",
  shop: "/en/shop",
  category: process.env.SHOP_CATEGORY ?? "/en/shop/c/propagation",
  pdp: process.env.SHOP_PDP ?? "/en/shop/products/CN-WS-001", // real product listed in sitemap.xml
};

// Category scores are 0..1; metrics in ms.
const budget = { performance: 0.9, accessibility: 0.95, "best-practices": 0.95, seo: 0.95 };
const metricBudget = { "largest-contentful-paint": 2500, "total-blocking-time": 300, "cumulative-layout-shift": 0.1 };

mkdirSync(".tmp/lighthouse", { recursive: true });
let failed = false;
for (const [name, path] of Object.entries(routes)) {
  const out = `.tmp/lighthouse/${name}-${formFactor}.json`;
  const args = ["lighthouse", base + path, "--output=json", `--output-path=${out}`, "--quiet",
    "--chrome-flags=--headless=new", `--form-factor=${formFactor}`];
  if (formFactor === "desktop") args.push("--preset=desktop");
  const run = spawnSync("npx", ["--yes", ...args], { stdio: "inherit" });
  if (run.status !== 0) { console.error(`${name}: lighthouse failed`); failed = true; continue; }
  const lhr = JSON.parse(readFileSync(out, "utf8"));
  for (const [id, min] of Object.entries(budget)) {
    const score = lhr.categories[id]?.score ?? 0;
    const ok = score >= min;
    failed ||= !ok;
    console.log(`${ok ? "PASS" : "FAIL"} ${name} ${id}: ${Math.round(score * 100)} (min ${min * 100})`);
  }
  for (const [id, max] of Object.entries(metricBudget)) {
    const value = lhr.audits[id]?.numericValue ?? Infinity;
    const ok = value <= max;
    failed ||= !ok;
    console.log(`${ok ? "PASS" : "FAIL"} ${name} ${id}: ${Math.round(value * 1000) / 1000} (max ${max})`);
  }
}
process.exit(failed ? 1 : 0);
