import { getTranslations } from "next-intl/server";
import { Container } from "@/components/ui/container";
import { Link } from "@/i18n/navigation";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import { ShopHomeSeo } from "@/components/shop/seo/ShopHomeSeo";
import { SeoProductCard } from "@/components/shop/seo/SeoProductCard";
import { categoryRoutePath, pagePath } from "@/lib/shop/category-routes";
import { pickLocalizedLabel } from "@/lib/shop/localized-label";
import type { ShopConfig } from "@/lib/cms/shop-config/types";
import type { ShopCategory } from "@/lib/shop/types";

type Props = {
  locale: string;
  heading: string;
  /** Locale-less path of this listing, used for pagination links. */
  basePath: string;
  items: CmsProduct[];
  page: number;
  totalPages: number;
  categories: ShopCategory[];
  activeCategoryId?: string;
  /** Shop root, page 1: render the same shape as the client ShopHome instead of the plain grid. */
  home?: { products: CmsProduct[]; heroSlides: ShopConfig["home"]["banners"] };
};

/**
 * Server-rendered, crawlable listing (H1, category links, product links, /page/N pagination).
 * Shown until the client catalog is ready, then replaced by the interactive shop.
 */
export async function ShopSeoListing({
  locale,
  heading,
  basePath,
  items,
  page,
  totalPages,
  categories,
  activeCategoryId,
  home,
}: Props) {
  const t = await getTranslations({ locale, namespace: "shop" });
  const pageHref = (n: number) => pagePath(basePath, n);

  const pagination =
    totalPages > 1 ? (
      <nav aria-label={t("seo.pagination")} className="mt-8 flex items-center justify-center gap-4 text-sm">
        {page > 1 ? (
          <Link href={pageHref(page - 1)} rel="prev" className="text-oboya-blue hover:underline">
            {t("seo.prev")}
          </Link>
        ) : null}
        <span>{t("seo.pageOf", { page, total: totalPages })}</span>
        {page < totalPages ? (
          <Link href={pageHref(page + 1)} rel="next" className="text-oboya-blue hover:underline">
            {t("seo.next")}
          </Link>
        ) : null}
      </nav>
    ) : null;

  if (home) {
    return (
      <>
        <h1 className="sr-only">{heading}</h1>
        <ShopHomeSeo
          locale={locale}
          products={home.products}
          categories={categories}
          featured={items.slice(0, 12)}
          heroSlides={home.heroSlides}
          pagination={pagination ? <Container size="wide" className="pb-24 lg:pb-12">{pagination}</Container> : null}
        />
      </>
    );
  }

  return (
    <section className="py-5 pb-24 md:py-12 lg:pb-12">
      <Container size="wide">
        <h1 className="text-2xl font-semibold text-oboya-blue-dark md:text-3xl">{heading}</h1>

        <nav aria-label={t("seo.categories")} className="mt-4">
          <ul className="flex flex-wrap gap-2">
            {categories.map((category) => (
              <li key={category.id}>
                <Link
                  href={categoryRoutePath(category)}
                  aria-current={category.id === activeCategoryId ? "page" : undefined}
                  className="inline-flex min-h-8 items-center rounded-full border border-border px-3 text-sm text-oboya-blue-dark hover:border-oboya-blue hover:text-oboya-blue"
                >
                  {pickLocalizedLabel(locale, category.name, category.nameI18n)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <ul className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 lg:gap-4 xl:gap-5">
          {items.map((product, index) => (
            <li key={product.id} className="flex">
              <SeoProductCard priority={index < 4} product={product} locale={locale} skuLabel={t("card.sku", { sku: product.sku || product.id })} />
            </li>
          ))}
        </ul>

        {pagination}
      </Container>
    </section>
  );
}
