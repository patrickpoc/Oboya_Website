import { describe, expect, it } from "vitest";
import messages from "../../../../messages/en/emails.json";
import { renderEmail, safePath } from "../templates/render";
import { EMAIL_TEMPLATES } from "../types";

const ctx = { locale: "en" as const, dpoEmail: "dpo@x.com", siteUrl: "https://site.test" };

describe("renderEmail", () => {
  it("renders every template with link-only content and footer", () => {
    for (const t of EMAIL_TEMPLATES) {
      const r = renderEmail(t, { reference: "RFQ-1", path: "/account/orders/1", validUntil: "2026-02-01", count: 2, missing: ["phone", "document:cnpj"] }, messages, ctx);
      expect(r.subject.length).toBeGreaterThan(0);
      expect(r.text).toContain("https://site.test/en/account/orders/1");
      expect(r.text).toContain("dpo@x.com");
      expect(r.text).toContain("https://site.test/en/privacy");
      expect(r.html).toContain("#004F7C");
    }
  });
  it("links staff templates to the unlocalized admin path and names the action", () => {
    const r = renderEmail("staff_customer_action", { reference: "RFQ-1", path: "/admin/orders/abc", action: "request_revision" }, messages, { ...ctx, locale: "pt-BR" });
    expect(r.text).toContain("https://site.test/admin/orders/abc");
    expect(r.text).not.toContain("/pt-BR/admin");
    expect(r.subject).toContain("revision");
  });
  it("localizes the quote validity date", () => {
    expect(renderEmail("expiring", { reference: "R", validUntil: "2026-02-01" }, messages, ctx).text).toContain("February 1, 2026");
  });
  it("lists missing field names for completeProfile", () => {
    const r = renderEmail("completeProfile", { missing: ["phone", "document:cnpj"] }, messages, ctx);
    expect(r.text).toContain("phone, company documents");
  });
  it("escapes html and strips newlines from the subject", () => {
    const r = renderEmail("rfqReceived", { reference: "<b>x</b>\nBcc: a@b.c" }, messages, ctx);
    expect(r.html).not.toContain("<b>x</b>");
    expect(r.subject).not.toMatch(/[\r\n]/);
  });
  it("rejects external or protocol-relative links", () => {
    expect(safePath("https://evil.com")).toBe("/account");
    expect(safePath("//evil.com")).toBe("/account");
    expect(safePath("/account/orders/1")).toBe("/account/orders/1");
  });
  it("pluralizes the digest", () => {
    expect(renderEmail("digest", { reference: "R", count: 3 }, messages, ctx).subject).toBe("3 updates on R");
  });
});
