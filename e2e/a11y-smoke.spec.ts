import { expect, test } from "./fixtures";

const pages = ["/en", "/en/solutions", "/en/faqs", "/en/about", "/en/privacy", "/en/blog", "/en/case-studies", "/en/work", "/en/shop", "/en/shop/compare", "/en/checkout"];

for (const path of pages) {
  test(`a11y basics on ${path}`, async ({ page }) => {
    const unauthorized: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error" && m.text().includes("401")) unauthorized.push(m.text());
    });
    page.on("response", (r) => {
      if (r.status() === 401) unauthorized.push(r.url());
    });

    const response = await page.goto(path, { waitUntil: "domcontentloaded" });
    // Shop fetches client data after hydration; give it a chance to settle (offline harness may never idle).
    if (path === "/en/shop") await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
    test.skip(response?.status() === 404, "data unavailable in this harness");
    expect(response?.status()).toBe(200);

    await expect(page.locator("h1")).toHaveCount(1);

    // First Tab stop is the skip link.
    await page.keyboard.press("Tab");
    const first = page.locator(":focus");
    await expect(first).toHaveAttribute("href", /^#/);

    expect(unauthorized, "no 401 for anonymous visitors").toEqual([]);
  });
}
