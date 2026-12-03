import { describe, expect, it } from "vitest";
import { sanitizeCmsHref } from "@/lib/cms/sanitize-href";

describe("sanitizeCmsHref", () => {
  it("accepts internal paths and https URLs", () => {
    expect(sanitizeCmsHref("/about", "/x")).toBe("/about");
    expect(sanitizeCmsHref(" /shop?a=1 ", "/x")).toBe("/shop?a=1");
    expect(sanitizeCmsHref("https://example.com/a", "/x")).toBe("https://example.com/a");
  });
  it("rejects everything else", () => {
    for (const bad of ["javascript:alert(1)", "//evil.com", "/\t/evil.com", "/\\evil.com", "/a b", "/a\nb", "contact", "http://x.com", "https://", "", 5])
      expect(sanitizeCmsHref(bad, "/x")).toBe("/x");
  });
});
