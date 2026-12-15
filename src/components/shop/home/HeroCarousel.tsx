"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { LEAD_CLASS, TITLE_CLASS } from "@/components/ui/typography";
import { useShop } from "@/contexts/ShopContext";
import { useMarketProducts } from "@/components/shop/home/useHomeProducts";
import { compareBoostDesc } from "@/lib/shop/boost";
import { needsUnoptimized } from "@/lib/shop/image-host";
import { pickLocalizedLabel } from "@/lib/shop/localized-label";
import { cn } from "@/lib/utils";

const AUTO_MS = 7000;
const NAV =
  "hidden size-11 items-center justify-center rounded-full border border-white/30 bg-white/10 text-white backdrop-blur transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white lg:inline-flex";

type Slide = {
  id: string;
  imageUrl: string;
  href: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  cta: string;
};

export function HeroCarousel() {
  const t = useTranslations("shop");
  const locale = useLocale();
  const { shopConfig } = useShop();
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const products = useMarketProducts();
  // Default hero art: boosted products first, then the first ones with an image.
  const showcase = useMemo(
    () =>
      products
        .filter((p) => Boolean(p.images?.[0]))
        .map((p, i) => ({ p, i }))
        .sort((a, b) => compareBoostDesc(a.p, b.p) || a.i - b.i)
        .slice(0, 4)
        .map(({ p }) => ({ id: p.id, src: p.images[0] })),
    [products]
  );

  const slides: Slide[] = shopConfig.home.banners
    .filter((b) => b.enabled && b.imageUrl.trim())
    .map((b) => ({
      id: b.id,
      imageUrl: b.imageUrl.trim(),
      href: b.href.trim(),
      eyebrow: pickLocalizedLabel(locale, t("home.heroEyebrow"), b.eyebrowI18n),
      title: pickLocalizedLabel(locale, t("home.heroTitle"), b.titleI18n),
      subtitle: pickLocalizedLabel(locale, t("home.heroSubtitle"), b.subtitleI18n),
      cta: pickLocalizedLabel(locale, t("home.heroPrimary"), b.ctaLabelI18n),
    }));
  if (slides.length === 0) {
    slides.push({
      id: "default",
      imageUrl: "",
      href: "",
      eyebrow: t("home.heroEyebrow"),
      title: t("home.heroTitle"),
      subtitle: t("home.heroSubtitle"),
      cta: t("home.heroPrimary"),
    });
  }
  const count = slides.length;
  // Only the first slide, the current one and the next one render an image (no eager fetch of every slide).
  const [visible, setVisible] = useState(true);
  const [tabHidden, setTabHidden] = useState(false);
  const rootRef = useRef<HTMLElement>(null);
  // Slides already shown stay mounted so going back never re-fetches or flashes.
  const [seen, setSeen] = useState<Set<number>>(() => new Set([0]));
  if (!seen.has(index)) setSeen(new Set(seen).add(index));
  const loaded = (i: number) => seen.has(i) || i === index || i === (index + 1) % count;

  const goTo = useCallback(
    (next: number) => {
      const el = trackRef.current;
      if (!el) return;
      const target = ((next % count) + count) % count;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollTo({ left: target * el.clientWidth, behavior: reduce ? "auto" : "smooth" });
      setIndex(target);
    },
    [count]
  );

  useEffect(() => {
    const onVis = () => setTabHidden(document.hidden);
    onVis();
    document.addEventListener("visibilitychange", onVis);
    const el = rootRef.current;
    const io = el ? new IntersectionObserver(([e]) => setVisible(e.isIntersecting)) : null;
    if (el) io?.observe(el);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      io?.disconnect();
    };
  }, []);

  useEffect(() => {
    if (count < 2 || paused || userPaused || tabHidden || !visible) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setTimeout(() => goTo(index + 1), AUTO_MS);
    return () => window.clearTimeout(timer);
  }, [count, paused, userPaused, tabHidden, visible, index, goTo]);

  const onScroll = () => {
    const el = trackRef.current;
    if (!el || !el.clientWidth) return;
    setIndex(Math.round(el.scrollLeft / el.clientWidth));
  };

  return (
    <section
      ref={rootRef}
      aria-roledescription="carousel"
      aria-label={t("home.heroEyebrow")}
      className="relative bg-oboya-blue-dark"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      <div
        ref={trackRef}
        onScroll={onScroll}
        className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {slides.map((slide, i) => {
          const hasImage = Boolean(slide.imageUrl);
          const showImage = hasImage && loaded(i);
          const primaryHref = slide.href || "/shop#best-sellers";
          return (
            <div
              key={slide.id}
              role="group"
              aria-roledescription="slide"
              aria-label={t("home.heroSlide", { index: i + 1, count })}
              aria-hidden={i !== index}
              className="relative w-full shrink-0 snap-start overflow-hidden"
            >
              {hasImage ? (
                <div className="absolute inset-0 lg:hidden">
                  {showImage ? (
                    <Image
                      src={slide.imageUrl}
                    alt=""
                    fill
                    sizes="100vw"
                    className="object-cover opacity-50"
                    priority={i === 0}
                    unoptimized={needsUnoptimized(slide.imageUrl)}
                    />
                  ) : null}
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
                    {slide.eyebrow}
                  </p>
                  <h2 className={cn(TITLE_CLASS, "mt-3 text-white")}>{slide.title}</h2>
                  <p className={cn(LEAD_CLASS, "mt-4 text-white/85")}>{slide.subtitle}</p>
                  <div className="mt-6 flex flex-wrap gap-3">
                    <Link
                      href={primaryHref}
                      tabIndex={i === index ? 0 : -1}
                      className={cn(
                        buttonVariants({ size: "lg" }),
                        "min-h-11 bg-oboya-green text-oboya-blue-dark hover:bg-oboya-green/90"
                      )}
                    >
                      {slide.cta}
                    </Link>
                    <Link
                      href="/checkout"
                      tabIndex={i === index ? 0 : -1}
                      className={cn(
                        buttonVariants({ size: "lg", variant: "outline" }),
                        "min-h-11 border-white/70 bg-transparent text-white hover:bg-white/10 hover:text-white"
                      )}
                    >
                      {t("home.heroSecondary")}
                    </Link>
                    {i === 0 ? (
                      <Link
                        href="/shop?all=1"
                        tabIndex={i === index ? 0 : -1}
                        className="inline-flex min-h-11 items-center px-2 text-sm font-medium text-white underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                      >
                        {t("home.allProducts")}
                      </Link>
                    ) : null}
                  </div>
                </div>
                {hasImage ? (
                  <div className="relative mx-auto hidden aspect-square w-full max-w-sm overflow-hidden rounded-full border-4 border-white/20 lg:block">
                    {showImage ? (
                      <Image
                        src={slide.imageUrl}
                      alt=""
                      fill
                      sizes="384px"
                      className="object-cover"
                      priority={i === 0}
                      unoptimized={needsUnoptimized(slide.imageUrl)}
                      />
                    ) : null}
                  </div>
                ) : showcase.length > 0 ? (
                  <ul aria-hidden className="mx-auto grid w-full max-w-[14rem] grid-cols-2 gap-3 lg:max-w-md lg:mx-auto lg:gap-4">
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
                        <Image
                          src={src}
                          alt=""
                          fill
                          sizes="(max-width: 1024px) 40vw, 200px"
                          className="object-contain p-3"
                          unoptimized={needsUnoptimized(src)}
                        />
                      </li>
                    ))}
                  </ul>
                ) : null}
              </Container>
            </div>
          );
        })}
      </div>

      {count > 1 ? (
        <>
          <button
            type="button"
            onClick={() => setUserPaused((v) => !v)}
            aria-pressed={userPaused}
            aria-label={userPaused ? t("home.heroPlay") : t("home.heroPause")}
            className="absolute right-3 bottom-3 flex size-11 items-center justify-center rounded-full border border-white/30 bg-white/10 text-white backdrop-blur transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            {userPaused ? <Play className="size-4" aria-hidden /> : <Pause className="size-4" aria-hidden />}
          </button>
          <div className="absolute inset-x-0 bottom-3 flex justify-center">
            <div className="flex items-center">
              {slides.map((slide, i) => (
                <button
                  key={slide.id}
                  type="button"
                  onClick={() => goTo(i)}
                  aria-label={t("home.heroGoTo", { index: i + 1 })}
                  aria-current={i === index}
                  className="group flex size-11 items-center justify-center focus-visible:outline-2 focus-visible:outline-white"
                >
                  <span
                    className={cn(
                      "h-2 rounded-full transition-all",
                      i === index ? "w-6 bg-oboya-green-light" : "w-2 bg-white/50"
                    )}
                  />
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={() => goTo(index - 1)}
            aria-label={t("home.heroPrev")}
            className={cn(NAV, "absolute left-4 top-1/2 -translate-y-1/2")}
          >
            <ChevronLeft className="size-5" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => goTo(index + 1)}
            aria-label={t("home.heroNext")}
            className={cn(NAV, "absolute right-4 top-1/2 -translate-y-1/2")}
          >
            <ChevronRight className="size-5" aria-hidden />
          </button>
        </>
      ) : null}
    </section>
  );
}
