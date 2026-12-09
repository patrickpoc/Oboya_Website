import { expect, test } from "./fixtures";

// Portal pages resolve the customer on the server via Supabase; the offline harness has no session
// or database, so dashboard/orders/company/profile/privacy UI is covered by unit tests, not here.
test.describe("account portal signed out (offline harness)", () => {
  for (const path of ["account", "account/orders", "account/company", "account/profile"]) {
    test(`/en/${path} redirects to login`, async ({ page }) => {
      await page.goto(`/en/${path}`, { waitUntil: "domcontentloaded" });
      await expect(page).toHaveURL(/\/en\/account\/login/);
    });
  }
});

test.describe("account APIs signed out (offline harness)", () => {
  for (const path of ["me", "orders", "history"]) {
    test(`GET /api/account/${path} is unavailable without Supabase`, async ({ request }) => {
      expect((await request.get(`/api/account/${path}`)).status()).toBe(503);
    });
  }
});
