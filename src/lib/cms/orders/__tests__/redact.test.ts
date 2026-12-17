import { describe, expect, it } from "vitest";
import { redactPayment } from "../redact";

const row = { accountSlug: "mp-br", accountLabel: "Oboya Ltda", payment: { attempts: [] } };

describe("redactPayment", () => {
  it("keeps payment data for super admins", () => {
    expect(redactPayment(row, { role: "super_admin", permissionOverrides: {} })).toBe(row);
  });
  it("strips account names and the payment block without payments view", () => {
    const out = redactPayment(row, { role: "no_such_role", permissionOverrides: {} });
    expect(out).toMatchObject({ accountSlug: null, accountLabel: null, payment: null });
  });
});
