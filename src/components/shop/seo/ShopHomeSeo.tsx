import Image from "next/image";
import { ChevronRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { CategoryIcon } from "@/components/shop/CategoryIcon";
import { SeoProductCard } from "@/components/shop/seo/SeoProductCard";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { LEAD_CLASS, SUBTITLE_CLASS, TITLE_CLASS } from "@/components/ui/typography";
import { Link } from "@/i18n/navigation";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import type { ShopConfig } from "@/lib/cms/shop-config/types";
import { compareBoostDesc } from "@/lib/shop/boost";
import { categoriesWithProducts, categoryCoverImage } from "@/lib/shop/category-media";
import { categoryRoutePath } from "@/lib/shop/category-routes";
import { needsUnoptimized } from "@/lib/shop/image-host";
import { pickLocalizedLabel } from "@/lib/shop/localized-label";
import type { ShopCategory, ShopProduct } from "@/lib/shop/types";
import { cn } from "@/lib/utils";

const FOCUS =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oboya-green";

type Props = {
  locale: string;
  products: CmsProduct[];
  categories: ShopCategory[];
  /** First page of the relevance-sorted listing; becomes the "best sellers" band. */
  featured: CmsProduct[];
  heroSlides: ShopConfig["home"]["banners"];
  /** Crawlable pagination to the rest of the catalog. */
  pagination: React.ReactNode;
};

/**
 * Server-rendered twin of the client ShopHome (hero, shop-by-category, best sellers), so the SSR HTML and the
 * hydrated shop share one shape. Visible, crawlable category and product links; no hidden content.
 */
export async function ShopHomeSeo({ locale, products, categories, featured, heroSlides, pagination }: Props) {
  const t = await getTranslations({ locale, namespace: "shop" });
  const shop = products as unknown as ShopProduct[];
  const slide = heroSlides.find((b) => b.enabled && b.imageUrl.trim());
  const imageUrl = slide?.imageUrl.trim() ?? "";
  const showcase = shop
    .filter((p) => Boolean(p.images?.[0]))
    .map((p, i) => ({ p, i }))
    .sort((a, b) => compareBoostDesc(a.p, b.p) || a.i - b.i)
    .slice(0, 4)
    .map(({ p }) => ({ id: p.id, src: p.images[0] }));
  const cards = categoriesWithProducts(categories, shop).map((category) => ({
    category,
    cover: categoryCoverImage(category.id, shop),
  }));
  const pick = (fallback: string, i18n?: Record<string, string | undefined>) =>
    pickLocalizedLabel(locale, fallback, i18n);

  return (
    <>
      <section className="relative bg-oboya-blue-dark">
        <div className="relative w-full overflow-hidden">
          {imageUrl ? (
            <div className="absolute inset-0 lg:hidden">
              <Image src={imageUrl} alt="" fill sizes="100vw" priority className="object-cover opacity-50" unoptimized={needsUnoptimized(imageUrl)} />
            </div>
          ) : (
            <div
              aria-hidden
              className="absolute inset-0 bg-[radial-gradient(circle_at_75%_85%,var(--oboya-green)_0%,transparent_40%),linear-gradient(135deg,var(--oboya-blue-dark),var(--oboya-blue))]"
            />
          )}
          <Container
            size="wide"
            className="relative grid min-h-[20rem] items-center gap-8 py-10 lg:min-h-[25rem] lg:grid-cols-[1.1fr_0.9fr]"
          >
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-oboya-green-light">
                {pick(t("home.heroEyebrow"), slide?.eyebrowI18n)}
              </p>
              <h2 className={cn(TITLE_CLASS, "mt-3 text-white")}>{pick(t("home.heroTitle"), slide?.titleI18n)}</h2>
              <p className={cn(LEAD_CLASS, "mt-4 text-white/85")}>{pick(t("home.heroSubtitle"), slide?.subtitleI18n)}</p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  href={slide?.href.trim() || "/shop#best-sellers"}
                  className={cn(buttonVariants({ size: "lg" }), "min-h-11 bg-oboya-green text-oboya-blue-dark hover:bg-oboya-green/90")}
                >
                  {pick(t("home.heroPrimary"), slide?.ctaLabelI18n)}
                </Link>
                <Link
                  href="/checkout"
                  className={cn(
                    buttonVariants({ size: "lg", variant: "outline" }),
                    "min-h-11 border-white/70 bg-transparent text-white hover:bg-white/10 hover:text-white"
                  )}
                >
                  {t("home.heroSecondary")}
                </Link>
                <Link
                  href="/shop?all=1"
                  className="inline-flex min-h-11 items-center px-2 text-sm font-medium text-white underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  {t("home.allProducts")}
                </Link>
              </div>
            </div>
            {imageUrl ? (
              <div className="relative mx-auto hidden aspect-square w-full max-w-sm overflow-hidden rounded-full border-4 border-white/20 lg:block">
                <Image src={imageUrl} alt="" fill sizes="384px" priority className="object-cover" unoptimized={needsUnoptimized(imageUrl)} />
              </div>
            ) : showcase.length > 0 ? (
              <ul aria-hidden className="mx-auto grid w-full max-w-[14rem] grid-cols-2 gap-3 lg:mx-auto lg:max-w-md lg:gap-4">
                {showcase.map(({ id, src }, n) => (
                  <li
                    key={id}
                    className={cn(
                      "relative aspect-square overflow-hidden rounded-3xl bg-white shadow-[0_8px_32px_rgb(1_32_63/22%)]",
                      n > 1 && "hidden lg:block",
                      n % 2 === 1 && "lg:translate-y-6",
                      n === 0 && "rounded-full"
                    )}
                  >
                    <Image src={src} alt="" fill sizes="(max-width: 1024px) 40vw, 200px" className="object-contain p-3" unoptimized={needsUnoptimized(src)} />
                  </li>
                ))}
              </ul>
            ) : null}
          </Container>
        </div>
      </section>

      {cards.length > 0 ? (
        <Container size="wide" className="py-6 md:py-10">
          <section aria-labelledby="home-categories-title">
            <h2 id="home-categories-title" className={`${TITLE_CLASS} mb-4 sm:mb-5`}>
              {t("home.shopByCategory")}
            </h2>
            <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-5">
              {cards.map(({ category, cover }) => {
                const name = pickLocalizedLabel(locale, category.name, category.nameI18n);
                const hint = category.subcategories
                  .slice(0, 3)
                  .map((s) => pickLocalizedLabel(locale, s.name, s.nameI18n))
                  .join(" · ");
                return (
                  <li key={category.id}>
                    <Link
                      href={categoryRoutePath(category)}
                      className={`group flex h-full flex-col overflow-hidden rounded-xl border border-border bg-white transition-shadow hover:shadow-md ${FOCUS}`}
                    >
                      <div className="relative aspect-[4/3] bg-oboya-soft-white">
                        {cover ? (
                          <Image src={cover} alt="" fill sizes="(max-width: 768px) 50vw, (max-width: 1280px) 33vw, 20vw" className="object-contain p-3" unoptimized={needsUnoptimized(cover)} />
                        ) : (
                          <div className="flex size-full items-center justify-center text-oboya-blue/60">
                            <CategoryIcon category={category} className="size-12" />
                          </div>
                        )}
                      </div>
                      <div className="flex flex-1 flex-col gap-1 p-2.5 sm:p-3">
                        <h3 className="flex items-start justify-between gap-1 text-sm leading-snug font-semibold break-words text-oboya-blue-dark [hyphens:auto] sm:text-base">
                          <span className="min-w-0">{name}</span>
                          <ChevronRight className="mt-0.5 size-4 shrink-0 text-oboya-blue sm:hidden" aria-hidden />
                        </h3>
                        {hint ? <p className="line-clamp-2 text-xs leading-snug text-muted-foreground">{hint}</p> : null}
                        <span className="mt-auto hidden min-h-11 items-center gap-1 pt-1 text-sm font-medium text-oboya-blue sm:inline-flex">
                          {t("home.shopCategory", { category: name })}
                          <ChevronRight className="size-4" aria-hidden />
                        </span>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        </Container>
      ) : null}

      {featured.length > 0 ? (
        <Container size="wide" className="py-6 md:py-10">
          <section id="best-sellers" aria-labelledby="best-sellers-title" className="scroll-mt-64">
            <div className="mb-3 sm:mb-4">
              <h2 id="best-sellers-title" className={SUBTITLE_CLASS}>
                {t("home.bestSellers")}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">{t("home.bestSellersHint")}</p>
            </div>
            <ul className="-mx-[var(--container-padding)] -my-2 flex snap-x snap-mandatory gap-3 overflow-x-auto px-[var(--container-padding)] py-3 [scrollbar-width:none] sm:gap-4 lg:-mx-2 lg:scroll-px-2 lg:px-2 [&::-webkit-scrollbar]:hidden">
              {featured.map((product) => (
                <li
                  key={product.id}
                  className="grid w-[72vw] max-w-64 shrink-0 snap-start md:w-[calc((100%-2rem)/3)] md:max-w-none lg:w-[calc((100%-3rem)/4)] xl:w-[calc((100%-4rem)/5)]"
                >
                  <div className="flex">
                    <SeoProductCard
                      product={product}
                      locale={locale}
                      Heading="h3"
                      skuLabel={t("card.sku", { sku: product.sku || product.id })}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </Container>
      ) : null}
      {pagination}
    </>
  );
}
