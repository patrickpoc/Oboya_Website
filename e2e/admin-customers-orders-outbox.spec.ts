import { expect, test, type Page } from "./fixtures";

const ts = "2026-10-20T12:00:00.000Z";

async function mockCms(page: Page) {
  await page.context().addCookies([{ name: "NEXT_LOCALE", value: "en", domain: "127.0.0.1", path: "/" }]);
  await page.route("**/api/cms/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const send = (json: unknown) => route.fulfill({ json });
    if (path === "/api/cms/users") return send({ users: [] });
    if (path === "/api/cms/access-control") return route.fulfill({ status: 403, json: {} });
    if (path === "/api/cms/customers")
      return send({ total: 1, items: [{
        id: "c1", accountType: "company", legalName: "Acme Growers Ltda", tradeName: null, countryCode: "BR",
        taxIdMasked: "**.***.***/0001-**", taxIdType: null, taxIdLabel: null, status: "active", complete: true,
        memberCount: 2, openOrderCount: 1, orderCount: 3, lastActivityAt: ts, createdAt: ts, crmAccountId: null,
      }] });
    if (path === "/api/cms/orders")
      return send({ total: 1, items: [{
        id: "o1", reference: "ORD-1001", status: "quoted", companyId: "c1", companyName: "Acme Growers Ltda",
        countryCode: "BR", currency: "USD", itemCount: 2, assigneeId: null, assigneeName: null, needsStaffAction: false,
        unreadMessages: 0, quoteValidUntil: null, currentQuoteVersion: 1, createdAt: ts, updatedAt: ts,
      }] });
    if (path === "/api/cms/orders/assignees") return send({ users: [] });
    if (path === "/api/cms/orders/count") return send({ count: 0 });
    if (path === "/api/cms/email-outbox/stats")
      return send({
        stats: { queued: 3, sent24h: 10, failed24h: 1, sentLastHour: 2, failedLastHour: 0, oldestQueuedAt: ts, providerErrors24h: 1, hourlyBudget: 100, paused: false },
        warnings: [{ code: "provider", level: "critical" }],
      });
    if (path === "/api/cms/email-outbox")
      return send({ total: 1, items: [{ id: "e1", recipient: "buyer@example.com", template: "otp", status: "failed", attempts: 3, last_error: "smtp_auth", created_at: ts }] });
    return send({ items: [], total: 0, count: 0 });
  });
}

const fits = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);

test.describe("admin customers, orders and e-mail outbox with mocked CMS", () => {
  test.beforeEach(async ({ page }) => mockCms(page));

  for (const width of [390, 1440]) {
    test(`customers list fits ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/admin/customers");
      await expect(page.getByText("Acme Growers Ltda").locator("visible=true").first()).toBeVisible();
      await fits(page);
    });

    test(`orders list fits ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/admin/orders");
      await expect(page.getByText("ORD-1001").locator("visible=true").first()).toBeVisible();
      await fits(page);
    });

    test(`e-mail outbox shows stats, warning and failed row at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/admin/settings/email-outbox");
      await expect(page.getByText("buyer@example.com")).toBeVisible();
      await expect(page.getByRole("alert").first()).toBeVisible();
      await fits(page);
    });
  }
});
