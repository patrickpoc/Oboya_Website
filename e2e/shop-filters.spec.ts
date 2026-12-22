import { expect, test } from "./fixtures";

const chip = (page: import("@playwright/test").Page) =>
  page.getByRole("button", { name: /^Remove filter/ });

test("shop filter survives reload and back button", async ({ page }) => {
  await page.goto("/en/shop?all=1", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Demo pot").first()).toBeVisible();
  await expect(chip(page)).toHaveCount(0);

  await page.getByRole("radio", { name: "On request" }).check();
  await expect(page).toHaveURL(/available=quote/);
  await expect(chip(page)).toHaveCount(1);

  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/available=quote/);
  await expect(chip(page)).toHaveCount(1);
  await expect(page.getByText("Demo quote-only pot").first()).toBeVisible();

  await page.goBack();
  await expect(page).not.toHaveURL(/available=quote/);
  await expect(chip(page)).toHaveCount(0);
  await page.goForward();
  await expect(chip(page)).toHaveCount(1);
});

test("quote list persists across reload", async ({ page }) => {
  // Seed once (a flag keeps the init script from re-seeding on reload, so only the app's own persistence is tested).
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem(
      "oboya-shop-quote",
      JSON.stringify({ countryCode: "US", currency: "USD", items: [{ productId: "SKU-001", quantity: 3 }] })
    );
  });
  await page.goto("/en/checkout", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Demo pot").first()).toBeVisible();
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByText("Demo pot").first()).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("oboya-shop-quote"))).toContain("SKU-001");
});
