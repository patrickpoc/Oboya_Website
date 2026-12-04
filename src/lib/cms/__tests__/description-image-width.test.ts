import { describe, expect, it } from "vitest";
import { sanitizeDescriptionForDisplay } from "@/lib/cms/enhance-description-html";
import { sanitizeRichHtml } from "@/lib/cms/sanitize-rich-html.core";

const display = (html: string) => sanitizeDescriptionForDisplay(html, "Expand image");
const imgAttrs = (out: string) => {
  // Quote-aware attribute names (a browser tokenizer treats ' inside "..." as plain text).
  const tag = /^<img\b((?:\s+[^\s"'<>\/=]+(?:="[^"]*")?)*)\s*\/?>$/.exec(out.trim());
  expect(tag).not.toBeNull();
  return Array.from(tag![1].matchAll(/\s+([^\s"'<>\/=]+)(?:="[^"]*")?/g)).map((m) => m[1]);
};

describe("description image width", () => {
  it("sanitizer keeps data-width on img", () => {
    expect(sanitizeRichHtml('<img src="/uploads/a.png" alt="a" data-width="240">')).toContain('data-width="240"');
  });
  it("display honours data-width, marks it fixed, and makes it focusable", () => {
    const out = display('<img src="/uploads/a.png" data-width="300" height="200" alt="a">');
    expect(out).toContain("width:300px");
    expect(out).toContain("data-fixed-width");
    expect(out).toContain('tabindex="0"');
    expect(out).not.toContain('height="200"');
  });
  it("legacy width/style do not fix the width", () => {
    const out = display('<img src="/uploads/a.png" style="width:120px" width="120" alt="a">');
    expect(out).not.toContain("data-fixed-width");
    expect(out).not.toContain("120");
  });
  it("empty alt gets an aria-label fallback", () => {
    expect(display('<img src="/uploads/a.png">')).toContain('aria-label="Expand image"');
  });
  it("cannot smuggle an event handler through a single quote in a double-quoted value", () => {
    const out = display(`<img src="/uploads/a.png" alt="P width='" title=" x onload=alert(1) y">`);
    expect(imgAttrs(out).some((n) => n.startsWith("on"))).toBe(false);
    expect(imgAttrs(out)).not.toContain("x");
  });
});
