import { describe, expect, it } from "vitest";
import { describeChanges, isWebsiteAuditModule, summarizeAuditChanges } from "@/lib/cms/audit/changes";

describe("summarizeAuditChanges", () => {
  it("lists changed scalar paths with short before/after", () => {
    const r = summarizeAuditChanges({ a: { title: "Old", n: 1 }, same: 1 }, { a: { title: "New", n: 1 }, same: 1 });
    expect(r).toEqual({ total: 1, items: [{ path: "a.title", before: "Old", after: "New" }] });
  });

  it("redacts secrets by key", () => {
    const r = summarizeAuditChanges({ apiKey: "abc", password: "x" }, { apiKey: "def", password: "y" });
    expect(JSON.stringify(r)).not.toMatch(/abc|def|"x"|"y"/);
    expect(r.items.every((c) => c.before === "[redacted]")).toBe(true);
  });

  it("redacts when any path segment is secret and caps path length", () => {
    const r = summarizeAuditChanges({ smtp: { host: "a", port: 1 }, x: { session: { id: "s1" } } }, { smtp: { host: "b", port: 2 }, x: { session: { id: "s2" } } });
    expect(JSON.stringify(r)).not.toMatch(/"a"|"b"|s1|s2/);
    expect(r.items.every((c) => c.before === "[redacted]")).toBe(true);
    const deep = "k".repeat(300);
    expect(summarizeAuditChanges({ [deep]: 1 }, { [deep]: 2 }).items[0].path.length).toBeLessThanOrEqual(200);
  });

  it("never stores long or rich text, only lengths", () => {
    const body = "<p>" + "x".repeat(500) + "</p>";
    const r = summarizeAuditChanges({ body: "<p>a</p>" }, { body });
    expect(r.items[0].note).toMatch(/text changed/);
    expect(JSON.stringify(r)).not.toContain("xxxxx");
  });

  it("summarises lists by count and caps entries", () => {
    const r = summarizeAuditChanges({ tags: ["a"] }, { tags: ["a", "b", "c"] });
    expect(r.items[0]).toMatchObject({ before: "1 items", after: "3 items" });
    const big = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`k${i}`, i]));
    const capped = summarizeAuditChanges({}, { ...big, x: 1 });
    expect(capped.items.length).toBeLessThanOrEqual(40);
    expect(capped.total).toBeGreaterThan(40);
  });

  it("compares id arrays per item and shows created/deleted top-level fields", () => {
    const r = summarizeAuditChanges({ l: [{ id: "1", t: "a" }] }, { l: [{ id: "1", t: "b" }] });
    expect(r.items[0].path).toBe("l[1].t");
    expect(summarizeAuditChanges(undefined, { title: "T", nested: { a: 1 } }).items).toEqual([
      { path: "title", before: undefined, after: "T" },
    ]);
    expect(describeChanges(summarizeAuditChanges({ a: 1 }, { a: 2 }))).toContain("a");
  });

  it("scopes to website modules", () => {
    expect(isWebsiteAuditModule("blog")).toBe(true);
    expect(isWebsiteAuditModule("marketplace")).toBe(false);
  });
});
