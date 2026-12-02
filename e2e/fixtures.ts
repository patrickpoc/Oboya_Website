import { test as base } from "@playwright/test";

export { expect, type Page } from "@playwright/test";

/**
 * Every test aborts non-GET /api/ requests by default. Routes registered later
 * by a spec (page.route) take precedence, so explicit mocks still work.
 */
export const test = base.extend<{ blockApiWrites: void }>({
  blockApiWrites: [
    async ({ page }, use) => {
      await page.route("**/api/**", (route) =>
        route.request().method() === "GET" ? route.fallback() : route.abort("blockedbyclient")
      );
      await use();
    },
    { auto: true },
  ],
});
