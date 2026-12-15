import { type NextRequest, NextResponse } from "next/server";

const LEGACY_CATEGORY_URL = /^\/(en|pt-BR|es|zh-CN)\/shop\/?$/;
const PAGEABLE_URL = /^\/(?:en|pt-BR|es|zh-CN)\/shop(?:\/c\/[^/]+(?:\/[^/]+)?)?$/;
const SLUG = /^[a-z0-9][a-z0-9-]*$/;

/** `/en/shop?category=x[&subcategory=y]` -> 308 `/en/shop/c/x[/y]` (other params kept). Ids/aliases are handled client-side. */
export function legacyCategoryRedirect(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const locale = LEGACY_CATEGORY_URL.exec(pathname)?.[1];
  const category = searchParams.get("category");
  const sub = searchParams.get("subcategory");
  if (!locale || !category || !SLUG.test(category) || (sub && !SLUG.test(sub))) return null;
  const url = request.nextUrl.clone();
  url.pathname = `/${locale}/shop/c/${category}${sub ? `/${sub}` : ""}`;
  url.searchParams.delete("category");
  url.searchParams.delete("subcategory");
  const rawPage = url.searchParams.get("page");
  if (rawPage !== null) {
    const n = /^\d{1,6}$/.test(rawPage) ? Number(rawPage) : 1;
    url.searchParams.delete("page");
    if (n > 1) url.pathname += `/page/${n}`;
  }
  return NextResponse.redirect(url, 308);
}

/** `/en/shop[/c/x[/y]]?page=N` -> 308 `.../page/N` (page=1 or junk -> base path; other params kept). */
export function pageParamRedirect(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const raw = searchParams.get("page");
  if (raw === null || !PAGEABLE_URL.test(pathname)) return null;
  const n = /^\d{1,6}$/.test(raw) ? Number(raw) : 1;
  const url = request.nextUrl.clone();
  url.searchParams.delete("page");
  url.pathname = `${pathname.replace(/\/$/, "")}${n > 1 ? `/page/${n}` : ""}`;
  return NextResponse.redirect(url, 308);
}
