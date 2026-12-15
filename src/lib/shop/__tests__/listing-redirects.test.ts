import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { legacyCategoryRedirect, pageParamRedirect } from "@/lib/shop/listing-redirects";

const req = (path: string) => new NextRequest(`http://localhost:3000${path}`);
const loc = (res: Response | null) => {
  expect(res?.status).toBe(308);
  const u = new URL(res!.headers.get("location")!);
  return u.pathname + u.search;
};

describe("legacyCategoryRedirect", () => {
  it("moves slug query to the route and keeps other params", () => {
    expect(loc(legacyCategoryRedirect(req("/en/shop?category=flowers&subcategory=roses&q=red")))).toBe(
      "/en/shop/c/flowers/roses?q=red"
    );
  });
  it("folds page into the same redirect", () => {
    expect(loc(legacyCategoryRedirect(req("/en/shop?category=a&page=2")))).toBe("/en/shop/c/a/page/2");
    expect(loc(legacyCategoryRedirect(req("/en/shop?category=a&subcategory=b&page=1")))).toBe("/en/shop/c/a/b");
  });
  it("ignores ids with unsafe chars, other paths and no category", () => {
    expect(legacyCategoryRedirect(req("/en/shop?category=Cat_1"))).toBeNull();
    expect(legacyCategoryRedirect(req("/en/shop/c/x?category=y"))).toBeNull();
    expect(legacyCategoryRedirect(req("/en/shop"))).toBeNull();
  });
});

describe("pageParamRedirect", () => {
  it("redirects ?page=N to the path form", () => {
    expect(loc(pageParamRedirect(req("/en/shop?page=2")))).toBe("/en/shop/page/2");
    expect(loc(pageParamRedirect(req("/pt-BR/shop/c/a/b?page=3&q=x")))).toBe("/pt-BR/shop/c/a/b/page/3?q=x");
  });
  it("sends page=1 or junk to the base path", () => {
    expect(loc(pageParamRedirect(req("/en/shop?page=1")))).toBe("/en/shop");
    expect(loc(pageParamRedirect(req("/en/shop/c/a?page=abc")))).toBe("/en/shop/c/a");
  });
  it("leaves other URLs alone", () => {
    expect(pageParamRedirect(req("/en/shop"))).toBeNull();
    expect(pageParamRedirect(req("/en/blog?page=2"))).toBeNull();
    expect(pageParamRedirect(req("/en/shop/products/x?page=2"))).toBeNull();
  });
});
