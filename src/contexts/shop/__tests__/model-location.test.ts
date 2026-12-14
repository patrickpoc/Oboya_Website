import { afterEach, describe, expect, it, vi } from "vitest";
import { currentLocationQuery, replaceListingQuery } from "@/contexts/shop/model";

function stubWindow(pathname: string, search = "") {
  const replaceState = vi.fn();
  vi.stubGlobal("window", { location: { pathname, search }, history: { state: null, replaceState } });
  return replaceState;
}

afterEach(() => vi.unstubAllGlobals());

describe("currentLocationQuery", () => {
  it("adds category params from the route path, also with /page/N", () => {
    stubWindow("/en/shop/c/flowers/roses", "?q=a");
    expect(currentLocationQuery()).toBe("q=a&category=flowers&subcategory=roses");
    stubWindow("/en/shop/c/flowers/page/2");
    expect(currentLocationQuery()).toBe("category=flowers");
  });
  it("prefers explicit query params", () => {
    stubWindow("/en/shop/c/flowers", "?category=other");
    expect(currentLocationQuery()).toBe("category=other");
  });
});

describe("replaceListingQuery", () => {
  it("keeps the category path when filters still match it", () => {
    const spy = stubWindow("/en/shop/c/flowers", "");
    replaceListingQuery("category=flowers&q=a");
    expect(spy).toHaveBeenCalledWith(null, "", "/en/shop/c/flowers?q=a");
  });
  it("drops /page/N when the listing changes", () => {
    const spy = stubWindow("/en/shop/c/flowers/page/2");
    replaceListingQuery("category=flowers&sort=price");
    expect(spy).toHaveBeenCalledWith(null, "", "/en/shop/c/flowers?sort=price");
    const spy2 = stubWindow("/en/shop/page/3");
    replaceListingQuery("q=x");
    expect(spy2).toHaveBeenCalledWith(null, "", "/en/shop/page/3".replace("/page/3", "") + "?q=x");
  });
  it("returns to /shop when filters leave the category", () => {
    const spy = stubWindow("/en/shop/c/flowers");
    replaceListingQuery("category=pots");
    expect(spy).toHaveBeenCalledWith(null, "", "/en/shop?category=pots");
  });
  it("does nothing when the URL is unchanged", () => {
    const spy = stubWindow("/en/shop", "?q=a");
    replaceListingQuery("q=a");
    expect(spy).not.toHaveBeenCalled();
  });
});
