import { expect, test } from "@playwright/test";

// Raw server HTML (no JS): what crawlers index.
test("shop listing, and category route are crawlable", async ({ request }) => {
  const shop = await (await request.get("/en/shop")).text();
  expect(shop).toMatch(/<h1[^>]*>/);
  const products = [...new Set(shop.match(/href="\/en\/shop\/products\/[^"]+"/g) ?? [])];
  expect(products.length).toBeGreaterThanOrEqual(1);
  expect(shop).toContain('rel="canonical" href="https://www.oboya-horticulture.com/en/shop"');

  // The offline seed has no categories; with live data the category route is exercised.
  const categoryHref = shop.match(/href="(\/en\/shop\/c\/[^"/]+)"/)?.[1];
  if (categoryHref) {
    const category = await request.get(categoryHref!);
    expect(category.status()).toBe(200);
    const categoryHtml = await category.text();
    expect(categoryHtml).toMatch(/<h1[^>]*>[^<]+/);
    expect(categoryHtml).toContain('"@type":"BreadcrumbList"');

    const slug = categoryHref!.split("/").pop()!;
    const legacy = await request.get(`/en/shop?category=${slug}&q=pot`, { maxRedirects: 0 });
    expect(legacy.status()).toBe(308);
    expect(legacy.headers().location).toContain(`/en/shop/c/${slug}?q=pot`);
  }
});

test("unknown category slug is a 404", async ({ request }) => {
  expect((await request.get("/en/shop/c/does-not-exist-zzz")).status()).toBe(404);
  expect((await request.get("/en/shop/c/%E0%A4%A")).status()).toBe(404);
});

test("redirects: /en/products and ?page=N", async ({ request }) => {
  const legacy = await request.get("/en/products", { maxRedirects: 0 });
  expect(legacy.status()).toBe(308);
  expect(legacy.headers().location).toContain("/en/shop");

  const paged = await request.get("/en/shop?page=2", { maxRedirects: 0 });
  expect(paged.status()).toBe(308);
  expect(paged.headers().location).toContain("/en/shop/page/2");

  const first = await request.get("/en/shop?page=1", { maxRedirects: 0 });
  expect(first.status()).toBe(308);
  expect(new URL(first.headers().location, "http://x").pathname).toBe("/en/shop");
});
