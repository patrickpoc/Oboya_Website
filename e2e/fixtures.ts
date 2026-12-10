import { test as base } from "@playwright/test";

export { expect, type Page } from "@playwright/test";

/**
 * Turnstile stub (the build uses Cloudflare's always-pass test site key): renders nothing (like an Invisible widget)
 * and hands back "e2e-token" (recording the widget action in `window.__turnstileActions`), or fires the error callback when `window.__turnstileFail` is set.
 */
const TURNSTILE_STUB = `window.turnstile = {
  render: function (el, o) {
    (window.__turnstileActions = window.__turnstileActions || []).push(o.action);
    setTimeout(function () { if (window.__turnstileFail) o["error-callback"](); else o.callback("e2e-token"); }, 0);
    return "e2e";
  },
  reset: function () {},
  remove: function () {},
};`;

/**
 * Every test aborts non-GET /api/ requests by default. Routes registered later
 * by a spec (page.route) take precedence, so explicit mocks still work.
 */
export const test = base.extend<{ blockApiWrites: void }>({
  blockApiWrites: [
    async ({ page }, use) => {
      await page.route("https://challenges.cloudflare.com/**", (route) =>
        route.fulfill({ contentType: "application/javascript", body: TURNSTILE_STUB })
      );
      await page.route("**/api/**", (route) =>
        route.request().method() === "GET" ? route.fallback() : route.abort("blockedbyclient")
      );
      await use();
    },
    { auto: true },
  ],
});
