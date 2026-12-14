import { describe, expect, it } from "vitest";
import { canOptimizeSrc, sanitizeRichHtml } from "@/lib/cms/sanitize-rich-html.core";
import { COOKIE_CONSENT_PREPAINT_SCRIPT } from "@/lib/privacy/cookie-consent";

const display = { expandLabel: "Expand" };
const img = (src: string) => sanitizeRichHtml(`<img src="${src}" alt="a">`, display);

describe("display img srcset", () => {
  it("optimizes plain local paths and allowlisted storage hosts", () => {
    expect(canOptimizeSrc("https://images.unsplash.com/photo-1")).toBe(true);
    expect(img("/uploads/a.jpg")).toContain("srcset=");
  });
  it("keeps plain src for local paths with a query and unknown hosts", () => {
    expect(canOptimizeSrc("/uploads/a.jpg?v=1")).toBe(false);
    expect(img("/uploads/a.jpg?v=1")).not.toContain("srcset=");
    expect(img("https://example.com/a.jpg")).not.toContain("srcset=");
  });
});

describe("cookie prepaint script", () => {
  it("uses an anchored cookie check", () => {
    expect(COOKIE_CONSENT_PREPAINT_SCRIPT).toContain("(^|; )oboya_cookie_consent=");
    expect(() => new Function(COOKIE_CONSENT_PREPAINT_SCRIPT)).not.toThrow();
  });
});
