import { expect, test, type Page } from "./fixtures";

const cart = { countryCode: "US", currency: "USD", items: [{ productId: "SKU-001", quantity: 2 }] };

async function seedCart(page: Page) {
  await page.addInitScript((c) => localStorage.setItem("oboya-shop-quote", JSON.stringify(c)), cart);
}

const me = (completeness: unknown) => ({
  email: "buyer@example.com",
  profile: { fullName: "", countryCode: "US" },
  company: null,
  completeness,
  actionNeeded: 0,
});

test.describe("checkout account gate (mocked /api/account/me)", () => {
  test("signed out shows the gate and keeps the cart", async ({ page }) => {
    await seedCart(page);
    await page.route("**/api/account/me", (route) =>
      route.fulfill({ status: 401, json: { error: "unauthorized", authFlags: { password: false, google: false, microsoft: false } } })
    );
    await page.goto("/en/checkout", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Sign in to send your request" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Send Code" })).toBeVisible();
    await expect(page.getByText("Demo pot").first()).toBeVisible();
    const stored = await page.evaluate(() => localStorage.getItem("oboya-shop-quote"));
    expect(stored).toContain("SKU-001");
  });

  test("incomplete profile shows the completeness card and keeps the cart", async ({ page }) => {
    await seedCart(page);
    await page.route("**/api/account/me", (route) =>
      route.fulfill({ json: me({ complete: false, missing: ["fullName", "phone", "accountType"] }) })
    );
    await page.goto("/en/checkout", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Sign in to send your request" })).toHaveCount(0);
    await expect(page.locator("#acc-name, input[autocomplete='name']").first()).toBeVisible();
    await expect(page.getByText("Demo pot").first()).toBeVisible();
  });

  test("complete profile shows neither gate nor card", async ({ page }) => {
    await seedCart(page);
    await page.route("**/api/account/me", (route) =>
      route.fulfill({ json: me({ complete: true, missing: [] }) })
    );
    await page.goto("/en/checkout", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Demo pot").first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Sign in to send your request" })).toHaveCount(0);
    await expect(page.locator("input[autocomplete='name']")).toHaveCount(0);
  });
});
