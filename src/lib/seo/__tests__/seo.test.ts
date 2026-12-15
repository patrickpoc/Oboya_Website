import { describe, expect, it } from "vitest";
import { siteAlternates } from "../alternates";
import { excerptFrom, pickDescription } from "../describe";
import {
  buildArticleJsonLd,
  buildBreadcrumbListJsonLd,
  buildFaqPageJsonLd,
  buildWebSiteJsonLd,
  serializeJsonLd,
} from "../jsonld";

describe("siteAlternates", () => {
  it("is self-referencing with 4 locales + x-default", () => {
    const a = siteAlternates("es", "about");
    expect(a.canonical).toBe("/es/about");
    expect(Object.keys(a.languages!)).toHaveLength(5);
    expect(a.languages!["x-default"]).toBe("/en/about");
    expect(siteAlternates("en").canonical).toBe("/en");
  });
});

describe("descriptions", () => {
  it("uses first sentence, strips html, caps at 160", () => {
    const long = "<p>" + "Word ".repeat(80) + "</p>";
    const out = excerptFrom(long);
    expect(out.length).toBeLessThanOrEqual(160);
    expect(out).not.toContain("<");
    expect(excerptFrom("This is a first sentence that is long enough to count. " + "More words follow here. ".repeat(10))).toBe(
      "This is a first sentence that is long enough to count.",
    );
  });
  it("keeps overrides, replaces empty or title-equal", () => {
    expect(pickDescription("A custom description written by an admin.", "Title", "Body")).toBe(
      "A custom description written by an admin.",
    );
    expect(pickDescription("Frequently Asked Questions", "FAQ", "How do I order? You can order online. We ship worldwide.")).toBe(
      "How do I order? You can order online. We ship worldwide.",
    );
    expect(pickDescription("Frequently asked questions about Oboya", "Frequently Asked Questions", "Answers: we ship worldwide in 5 days.")).toBe(
      "Answers: we ship worldwide in 5 days.",
    );
    expect(pickDescription("Contact Us | Oboya Horticulture", "Contact Us", "Reach our team today.")).toBe(
      "Reach our team today.",
    );
    expect(pickDescription("", "T", "Body text")).toBe("Body text");
    expect(pickDescription("x".repeat(300), "T").length).toBeLessThanOrEqual(160);
  });
});

describe("jsonld", () => {
  it("escapes script-closing sequences", () => {
    expect(serializeJsonLd({ a: "</script>" })).not.toContain("</script>");
  });
  it("builds types", () => {
    expect(buildWebSiteJsonLd("en").potentialAction.target.urlTemplate).toContain("/en/shop?q={search_term_string}");
    expect(buildBreadcrumbListJsonLd([{ name: "A", path: "/en" }]).itemListElement[0].item).toMatch(/^https:/);
    expect(buildArticleJsonLd({ headline: "H", path: "/en/blog/x", locale: "en", datePublished: "2026-01-01" })["@type"]).toBe("Article");
    expect(buildFaqPageJsonLd([{ question: "q", answer: "a" }, { question: "", answer: "x" }]).mainEntity).toHaveLength(1);
  });
});
