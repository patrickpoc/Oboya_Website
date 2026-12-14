import { notFound, permanentRedirect } from "next/navigation";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ShopListingPage } from "@/components/shop/seo/ShopListingPage";
import { routing } from "@/i18n/routing";
import {
  listingTotalPages,
  paginateListing,
  parsePageSegment,
  readShopSeoCatalog,
} from "@/lib/shop/catalog-server";
import { entityPublicKey } from "@/lib/shop/filter-groups";
import {
  categoryRoutePath,
  resolveCategoryRoute,
  resolveLegacyCategoryQuery,
  safeDecode,
} from "@/lib/shop/category-routes";
import { pickLocalizedLabel } from "@/lib/shop/localized-label";
import { shopAlternates } from "@/lib/shop/seo";

type Props = {
  params: Promise<{ locale: string; category: string; sub?: string[] }>;
};

/** Categories/subcategories with at least one product, plus their pages 2..N. Others render on demand. */
export async function generateStaticParams() {
  const { products, categories } = await readShopSeoCatalog();
  const entries = categories.flatMap((category) => {
    const key = entityPublicKey(category);
    return [
      { category, sub: [] as string[], opts: { categoryId: category.id } },
      ...category.subcategories.map((s) => ({
        category,
        sub: [entityPublicKey(s)],
        opts: { categoryId: category.id, subcategoryId: s.id },
      })),
    ].map((e) => ({ ...e, key }));
  });
  return routing.locales.flatMap((locale) =>
    entries.flatMap(({ key, sub, opts }) => {
      if (paginateListing(products, { ...opts, page: 1 }).total === 0) return [];
      const total = listingTotalPages(products, opts);
      return [
        { locale, category: key, sub },
        ...Array.from({ length: total - 1 }, (_, i) => ({
          locale,
          category: key,
          sub: [...sub, "page", String(i + 2)],
        })),
      ];
    })
  );
}

async function resolve({ params }: Props) {
  const { locale, category, sub: rawSub = [] } = await params;
  // Trailing `page/<n>` is pagination, not a subcategory.
  let sub = rawSub;
  let page = 1;
  let paged = false;
  if (sub.length >= 2 && sub[sub.length - 2] === "page") {
    const n = parsePageSegment(sub[sub.length - 1]);
    if (n === null) notFound();
    page = n;
    paged = true;
    sub = sub.slice(0, -2);
  }
  if (sub.length > 1) notFound();
  const categoryKey = safeDecode(category);
  const subKey = sub[0] === undefined ? undefined : safeDecode(sub[0]);
  if (categoryKey === null || subKey === null) notFound();

  const { products, categories } = await readShopSeoCatalog();
  const target = resolveCategoryRoute(categories, categoryKey, subKey);
  if (!target) {
    // Old ids/aliases still resolve: send them to the canonical slug.
    const legacy = resolveLegacyCategoryQuery(categories, categoryKey, subKey);
    if (legacy) permanentRedirect(`/${locale}${categoryRoutePath(legacy.category, legacy.subcategory)}`);
    notFound();
  }
  const basePath = categoryRoutePath(target.category, target.subcategory);
  const opts = { categoryId: target.category.id, subcategoryId: target.subcategory?.id };
  const totalPages = listingTotalPages(products, opts);
  if (paged && page <= 1) permanentRedirect(`/${locale}${basePath}`);
  if (page > totalPages) notFound();

  const label = (e: { name: string; nameI18n?: Parameters<typeof pickLocalizedLabel>[2] }) =>
    pickLocalizedLabel(locale, e.name, e.nameI18n);
  return {
    locale,
    products,
    categories,
    page,
    basePath,
    opts,
    ...target,
    categoryName: label(target.category),
    subName: target.subcategory ? label(target.subcategory) : null,
  };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const r = await resolve(props);
  const t = await getTranslations({ locale: r.locale, namespace: "shop" });
  const name = r.subName ?? r.categoryName;
  const empty = paginateListing(r.products, { ...r.opts, page: 1 }).total === 0;
  const total = paginateListing(r.products, { ...r.opts, page: 1 }).total;
  const title = t("seo.categoryTitle", { category: name });
  return {
    title: r.page > 1 ? t("seo.pagedTitle", { title, page: r.page }) : title,
    description: t("seo.categoryDescription", { category: name, count: total }),
    alternates: shopAlternates(r.locale, r.basePath, r.page),
    ...(empty ? { robots: { index: false } } : {}),
  };
}

export default async function ShopCategoryPage(props: Props) {
  setRequestLocale((await props.params).locale);
  const r = await resolve(props);
  const listing = paginateListing(r.products, { ...r.opts, page: r.page });
  const trail = [{ name: r.categoryName, path: categoryRoutePath(r.category) }];
  if (r.subcategory) trail.push({ name: r.subName as string, path: r.basePath });

  return (
    <ShopListingPage
      locale={r.locale}
      heading={r.subName ?? r.categoryName}
      basePath={r.basePath}
      items={listing.items}
      page={listing.page}
      totalPages={listing.totalPages}
      categories={r.categories}
      activeCategoryId={r.category.id}
      trail={trail}
    />
  );
}
