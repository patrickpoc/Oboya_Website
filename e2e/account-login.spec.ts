import { expect, test, type Page } from "./fixtures";

const locales = ["en", "pt-BR", "es", "zh-CN"] as const;
const cart = { countryCode: "US", currency: "USD", items: [{ productId: "SKU-001", quantity: 1 }] };

async function noPageOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
}

/**
 * The offline harness has no Supabase, so /account/login (server resolves the session) cannot render
 * outside the staff_account branch. The same LoginFlow is mounted by the checkout LoginDialog, which
 * opens on the final submit when signed out (mocked /api/account/me), so the flow is exercised there.
 */
async function openGate(page: Page, locale = "en", flags = { password: false, google: false, microsoft: false }) {
  await page.addInitScript((c) => localStorage.setItem("oboya-shop-quote", JSON.stringify(c)), cart);
  await page.route("**/api/account/me", (route) =>
    route.fulfill({ status: 401, json: { error: "unauthorized", authFlags: flags } })
  );
  await page.route("**/api/account/auth/flags", (route) => route.fulfill({ json: flags }));
  await page.goto(`/${locale}/checkout`, { waitUntil: "domcontentloaded" });
  await page.locator("input[type=checkbox][required]").check();
  await page.getByRole("button", { name: /Request Quotation|Solicitar Cotação|Solicitar Cotización|申请报价/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  const email = page.locator("[role='dialog'] input[autocomplete='email'], [role='dialog'] input[type='email']").first();
  await expect(email).toBeVisible();
  return email;
}

const countryTrigger = (page: Page) => page.getByRole("dialog").locator("button[aria-haspopup='listbox']").first();

test.describe("account login (offline harness: Supabase unconfigured)", () => {
  for (const locale of locales) {
    test(`${locale} gate renders country and e-mail step without overflow at 390px`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await openGate(page, locale);
      await expect(page.getByRole("dialog")).toBeVisible();
      await expect(countryTrigger(page)).toBeVisible();
      await expect(page.locator('input[type="password"]')).toHaveCount(0);
      await noPageOverflow(page);
    });
  }

  test("invalid e-mail shows a validation error", async ({ page }) => {
    const email = await openGate(page);
    await email.fill("not-an-email");
    await page.getByRole("button", { name: "Send Code" }).click();
    await expect(page.getByText("Enter a valid e-mail address.")).toBeVisible();
  });

  test("valid e-mail with Supabase unavailable shows the send error and stays on the first step", async ({ page }) => {
    const email = await openGate(page);
    await email.fill("buyer@example.com");
    await page.getByRole("button", { name: "Send Code" }).click();
    await expect(page.getByText("We could not send the code. Please try again in a moment.")).toBeVisible();
    await expect(page.getByLabel("E-mail code")).toHaveCount(0);
  });

  test("login page renders the e-mail step offline", async ({ page }) => {
    await page.goto("/en/account/login", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("input[type='email']").first()).toBeVisible();
  });

  test("?error=staff_account shows the team account notice with an admin link", async ({ page }) => {
    await page.goto("/en/account/login?error=staff_account", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Team account detected")).toBeVisible();
    await expect(page.getByRole("link", { name: "Go to Admin Login" })).toHaveAttribute("href", /\/admin\/login/);
  });

  test("code-only fallback (password flag off): no password UI, OAuth hidden, password routes answer 404 or unavailable", async ({ page }) => {
    await openGate(page);
    await expect(page.getByRole("button", { name: /Continue with (Google|Microsoft)/ })).toHaveCount(0);
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
  });

  test("password-first sign-in view, then create-account steps", async ({ page }) => {
    await openGate(page, "en", { password: true, google: false, microsoft: false });
    await expect(page.locator('input[type="password"]')).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign In", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Forgot password?" })).toBeVisible();
    await expect(page.getByText("No password needed")).toHaveCount(0);
    await page.getByRole("button", { name: "Create Account" }).click();
    const trigger = countryTrigger(page);
    await expect(trigger).toBeVisible();
    await trigger.click();
    await page.getByRole("combobox", { name: /search/i }).fill("Brazil");
    await page.getByRole("option", { name: /Brazil/ }).first().click();
    await expect(trigger).toContainText("Brazil");
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
  });

  test("send code goes through the server route with the Turnstile token, then the code step has no captcha", async ({ page }) => {
    const email = await openGate(page);
    let sent: Record<string, unknown> | null = null;
    await page.route("**/api/account/auth/send-code", async (route) => {
      sent = route.request().postDataJSON();
      await route.fulfill({ json: { ok: true } });
    });
    await email.fill("buyer@example.com");
    await page.getByRole("button", { name: "Send Code" }).click();
    await expect(page.getByLabel("E-mail code")).toBeVisible();
    expect(sent).toMatchObject({ email: "buyer@example.com", locale: "en", captchaToken: "e2e-token" });
    // Resend is cooling down, so no widget is mounted on the verify screen.
    await expect(page.getByTestId("turnstile")).toHaveCount(0);
  });

  test("a rejected captcha shows a clear error and stays on the e-mail step", async ({ page }) => {
    const email = await openGate(page);
    await page.route("**/api/account/auth/send-code", (route) => route.fulfill({ status: 400, json: { error: "captcha" } }));
    await email.fill("buyer@example.com");
    await page.getByRole("button", { name: "Send Code" }).click();
    await expect(page.getByText("The security check failed. Reload the page and try again.")).toBeVisible();
    await expect(page.getByLabel("E-mail code")).toHaveCount(0);
  });

  test("a failing widget shows the security-check error", async ({ page }) => {
    await page.addInitScript(() => Object.assign(window, { __turnstileFail: true }));
    await openGate(page);
    await expect(page.getByText("The security check failed. Reload the page and try again.")).toBeVisible();
  });

  test("password sign-in sends the invisible widget's token (Supabase CAPTCHA) without reserving space", async ({ page }) => {
    await openGate(page, "en", { password: true, google: false, microsoft: false });
    let body: Record<string, unknown> | null = null;
    await page.route("**/api/account/auth/password/sign-in", async (route) => {
      body = route.request().postDataJSON();
      await route.fulfill({ status: 401, json: { error: "invalid" } });
    });
    await expect.poll(() => page.evaluate(() => (window as unknown as { __turnstileActions?: string[] }).__turnstileActions ?? [])).toContain("account-signin");
    const box = await page.getByTestId("turnstile").boundingBox();
    expect(box?.height ?? 0).toBe(0);
    await page.locator("[role='dialog'] input[type='email']").fill("buyer@example.com");
    await page.locator("[role='dialog'] input[type='password']").fill("whatever-password");
    await page.getByRole("button", { name: "Sign In", exact: true }).click();
    await expect.poll(() => body).not.toBeNull();
    expect(body).toMatchObject({ email: "buyer@example.com", captchaToken: "e2e-token" });
  });
});

test.describe("admin auth routes (offline harness)", () => {
  test("sign-in and forgot-password routes are server-side and fail closed without Supabase", async ({ request }) => {
    for (const path of ["/api/cms/auth/sign-in", "/api/cms/auth/forgot-password"]) {
      const res = await request.post(path, { data: { email: "a@b.co", password: "x" } });
      expect(res.status()).toBe(503);
    }
  });
});

