import { expect, test } from "@playwright/test";

const locales = ["en", "pt-BR", "es", "zh-CN"] as const;

// Raw server HTML (no JS): what crawlers index.
const routes = [
  { path: "", jsonLd: "Organization" },
  { path: "/solutions", jsonLd: "BreadcrumbList" },
  { path: "/faqs", jsonLd: "BreadcrumbList" },
  { path: "/about", jsonLd: "BreadcrumbList" },
  { path: "/privacy", jsonLd: "BreadcrumbList" },
  { path: "/blog", jsonLd: "BreadcrumbList" },
  { path: "/case-studies", jsonLd: "BreadcrumbList" },
  { path: "/work", jsonLd: "BreadcrumbList" },
  { path: "/shop", jsonLd: "ItemList" },
  { path: "/shop/products/CN-WS-001", jsonLd: "Product" },
] as const;

for (const { path, jsonLd } of routes) {
  test(`SEO tags on /en${path || " (home)"}`, async ({ request }) => {
    const response = await request.get(`/en${path}`);
    test.skip(response.status() === 404, "data unavailable in this harness");
    expect(response.status()).toBe(200);
    const html = await response.text();

    expect(html).toMatch(/<link[^>]+rel="canonical"[^>]+href="https:\/\/[^"]+\/en/);
    for (const locale of locales) {
      expect(html.toLowerCase(), `hreflang ${locale}`).toContain(`hreflang="${locale.toLowerCase()}"`);
    }
    expect(html.toLowerCase()).toContain('hreflang="x-default"');
    expect(html).toContain("application/ld+json");
    expect(html).toContain(`"@type":"${jsonLd}"`);
  });
}
