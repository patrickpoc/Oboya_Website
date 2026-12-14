import { expect, test, type Page } from "./fixtures";

const cart = { countryCode: "US", currency: "USD", items: [{ productId: "SKU-001", quantity: 2 }] };
const NO_FLAGS = { password: false, google: false, microsoft: false };

async function seedCart(page: Page) {
  await page.addInitScript((c) => localStorage.setItem("oboya-shop-quote", JSON.stringify(c)), cart);
  await page.route("**/api/account/auth/flags", (route) => route.fulfill({ json: NO_FLAGS }));
}

const me = (completeness: unknown) => ({
  email: "buyer@example.com",
  profile: { fullName: "", countryCode: "US" },
  company: null,
  completeness,
  actionNeeded: 0,
});

/** The request is usable signed out; the account step only runs on the final submit. */
async function openAndSubmit(page: Page) {
  await page.goto("/en/checkout", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Demo pot").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Sign in to send your request" })).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.locator("input[type=checkbox][required]").check();
  await page.getByRole("button", { name: "Request Quotation" }).click();
}

test.describe("checkout account step on submit (mocked /api/account/me)", () => {
  test("signed out: submit opens the login dialog and keeps the cart", async ({ page }) => {
    await seedCart(page);
    await page.route("**/api/account/me", (route) =>
      route.fulfill({ status: 401, json: { error: "unauthorized", authFlags: NO_FLAGS } })
    );
    await openAndSubmit(page);
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("input[type='email']").first()).toBeVisible();
    const stored = await page.evaluate(() => localStorage.getItem("oboya-shop-quote"));
    expect(stored).toContain("SKU-001");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText("Demo pot").first()).toBeVisible();
  });

  test("incomplete profile: submit opens the completeness dialog with the missing fields", async ({ page }) => {
    await seedCart(page);
    await page.route("**/api/account/me", (route) =>
      route.fulfill({ json: me({ complete: false, missing: ["fullName", "phone", "accountType"] }) })
    );
    await openAndSubmit(page);
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("input[autocomplete='name']").first()).toBeVisible();
    await expect(page.getByText("Demo pot").first()).toBeVisible();
  });

  test("complete profile: submit sends the request without any dialog", async ({ page }) => {
    await seedCart(page);
    await page.route("**/api/account/me", (route) =>
      route.fulfill({ json: me({ complete: true, missing: [] }) })
    );
    const rfq = page.waitForRequest((req) => req.url().includes("/api/shop/rfq") && req.method() === "POST");
    await openAndSubmit(page);
    await rfq;
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // The harness aborts API writes, so the page shows the retry state and keeps the cart.
    await expect(page.getByText("We could not submit your request", { exact: false })).toBeVisible();
    await expect(page.getByText("Demo pot").first()).toBeVisible();
  });
});
