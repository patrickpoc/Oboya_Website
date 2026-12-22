import { expect, test, type Page } from "./fixtures";

// Every payment endpoint is mocked: the e2e server runs without Supabase and never talks to Mercado Pago.
const ATTEMPT = "11111111-1111-4111-8111-111111111111";
const ORDER = "22222222-2222-4222-8222-222222222222";
const MP_URL = "https://sandbox.mercadopago.com.br/mock/checkout?pref_id=pref-1";
const NO_FLAGS = { password: false, google: false, microsoft: false };
const GATEWAYS = { gateways: [{ country: "BR", currency: "BRL" }] };

async function seed(page: Page, items: Array<{ productId: string; quantity: number }>) {
  await page.addInitScript((c) => localStorage.setItem("oboya-shop-quote", JSON.stringify(c)), { countryCode: "BR", currency: "BRL", items });
  await page.route("**/api/account/auth/flags", (route) => route.fulfill({ json: NO_FLAGS }));
  await page.route("**/api/shop/payments/config", (route) => route.fulfill({ json: GATEWAYS }));
  await page.route("**/api/account/me", (route) =>
    route.fulfill({
      json: {
        email: "buyer@example.com",
        profile: { fullName: "Ana Buyer", countryCode: "BR" },
        company: { id: "c1" },
        completeness: { complete: true, missing: [] },
        actionNeeded: 0,
        authFlags: NO_FLAGS,
        hasPassword: true,
      },
    })
  );
}

test.describe("online payment (mocked gateway)", () => {
  test("eligible BRL cart: pay now redirects, return page turns approved after the simulated webhook", async ({ page }) => {
    await seed(page, [{ productId: "SKU-001", quantity: 2 }]);
    let checkoutBody: Record<string, unknown> | null = null;
    await page.route("**/api/shop/payments/checkout", (route) => {
      checkoutBody = route.request().postDataJSON() as Record<string, unknown>;
      return route.fulfill({ json: { attemptId: ATTEMPT, orderId: ORDER, reference: "PAY-BR-TEST0001", redirectUrl: MP_URL } });
    });
    // The "gateway" page: bounce back to the return URL like MP's auto_return would.
    await page.route("https://sandbox.mercadopago.com.br/**", (route) =>
      route.fulfill({ contentType: "text/html", body: `<a id="back" href="http://127.0.0.1:${new URL(page.url()).port}/en/checkout/return/${ATTEMPT}?outcome=success">back</a>` })
    );
    let status = "redirected";
    await page.route(`**/api/shop/payments/attempts/${ATTEMPT}`, (route) =>
      route.fulfill({
        json: { attemptId: ATTEMPT, orderId: ORDER, reference: "PAY-BR-TEST0001", status, amount: 100, currency: "BRL", paymentType: "credit_card", redirectUrl: status === "redirected" ? MP_URL : null },
      })
    );

    await page.goto("/en/checkout", { waitUntil: "domcontentloaded" });
    const payNow = page.getByRole("button", { name: "Pay now" }).first();
    await expect(payNow).toBeVisible();
    await payNow.click();
    await page.waitForURL(/sandbox\.mercadopago\.com\.br/);
    // Client prices are never sent.
    expect(JSON.stringify(checkoutBody)).not.toMatch(/price|total|amount/i);

    await page.goto(`/en/checkout/return/${ATTEMPT}?outcome=success`, { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("link", { name: "Continue payment" })).toBeVisible();
    status = "approved"; // simulated webhook applied
    await expect(page.getByRole("heading", { name: "Payment approved" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("link", { name: "View order" })).toBeVisible();
  });

  test("a quote-only item hides Pay now and shows the unavailable message", async ({ page }) => {
    await seed(page, [{ productId: "SKU-001", quantity: 1 }, { productId: "SKU-002", quantity: 1 }]);
    await page.goto("/en/checkout", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Payment unavailable because the cart contains a quote-only product")).toBeVisible();
    await expect(page.getByRole("button", { name: "Pay now" })).toHaveCount(0);
  });

  test("test-mode gateway: dialog gates the redirect; cancel sends nothing more, continue posts confirmTest", async ({ page }) => {
    await seed(page, [{ productId: "SKU-001", quantity: 2 }]);
    await page.route("**/api/shop/payments/config", (route) => route.fulfill({ json: { gateways: [{ country: "BR", currency: "BRL", testMode: true }] } }));
    const bodies: Array<Record<string, unknown>> = [];
    await page.route("**/api/shop/payments/checkout", (route) => {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      bodies.push(body);
      if (body.confirmTest !== true) return route.fulfill({ status: 409, json: { error: "test_confirmation_required" } });
      return route.fulfill({ json: { attemptId: ATTEMPT, orderId: ORDER, reference: "PAY-BR-TEST0002", redirectUrl: MP_URL } });
    });
    await page.route("https://sandbox.mercadopago.com.br/**", (route) => route.fulfill({ contentType: "text/html", body: "<p>gateway</p>" }));

    await page.goto("/en/checkout", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Pay now" }).first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Store in test period")).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    expect(bodies).toHaveLength(1);
    expect(bodies[0].confirmTest).toBeUndefined();

    await page.getByRole("button", { name: "Pay now" }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Continue anyway (test)" }).click();
    await page.waitForURL(/sandbox\.mercadopago\.com\.br/);
    expect(bodies.at(-1)?.confirmTest).toBe(true);
  });
});
