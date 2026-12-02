"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { motion, AnimatePresence, useInView, useReducedMotion } from "framer-motion";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Container } from "@/components/ui/container";
import {
  fadeInUp,
  crossfadeTransition,
  contentSwapTransition,
  revealViewport,
} from "@/lib/animations";
import type { HomepageSettings } from "@/lib/cms/repositories/homepage-repository";
import { pickLocalized } from "@/lib/cms/utils";

const SWIPE_THRESHOLD = 48;
const AUTOPLAY_INTERVAL_MS = 6000;

function subscribeVisibility(callback: () => void) {
  document.addEventListener("visibilitychange", callback);
  return () => document.removeEventListener("visibilitychange", callback);
}
const getTabHidden = () => document.hidden;
const getServerTabHidden = () => false;

interface CapabilitiesProps {
  data: HomepageSettings["capabilities"];
  locale: string;
  animationsEnabled?: boolean;
}

export function Capabilities({
  data,
  locale,
  animationsEnabled = true,
}: CapabilitiesProps) {
  const t = useTranslations("common");
  const items = data.items;
  const [index, setIndex] = useState(0);
  const pointerStartX = useRef<number | null>(null);
  const count = items.length;
  const slide = items[index];
  const wrapperRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();
  const inView = useInView(wrapperRef);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const tabHidden = useSyncExternalStore(
    subscribeVisibility,
    getTabHidden,
    getServerTabHidden
  );

  const go = useCallback(
    (dir: -1 | 1) => {
      if (count < 1) return;
      setIndex((prev) => (prev + dir + count) % count);
    },
    [count]
  );

  const autoplay =
    count >= 2 && !reducedMotion && inView && !hovered && !focused && !tabHidden;

  useEffect(() => {
    if (!autoplay) return;
    const id = setTimeout(() => go(1), AUTOPLAY_INTERVAL_MS);
    return () => clearTimeout(id);
  }, [autoplay, index, go]);

  const onPointerDown = (event: React.PointerEvent) => {
    pointerStartX.current = event.clientX;
  };

  const onPointerUp = (event: React.PointerEvent) => {
    if (pointerStartX.current == null) return;
    const delta = event.clientX - pointerStartX.current;
    pointerStartX.current = null;
    if (Math.abs(delta) < SWIPE_THRESHOLD) return;
    go(delta < 0 ? 1 : -1);
  };

  if (!slide) return null;

  const title = pickLocalized(slide.title, locale);
  const description = pickLocalized(slide.description, locale);
  const sectionTitle = pickLocalized(data.title, locale).trim();
  const sectionCta = pickLocalized(data.ctaLabel, locale).trim();
  const slideCta = (slide.ctaLabel && pickLocalized(slide.ctaLabel, locale).trim()) || sectionCta;
  const linkClass =
    "inline-flex min-h-10 items-center font-body text-base font-semibold text-white underline decoration-white/60 underline-offset-4 transition-colors hover:decoration-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80";

  return (
    <section className="bg-oboya-soft-white py-[var(--section-y)]">
      <Container>
        <motion.div
          initial={animationsEnabled ? "hidden" : false}
          whileInView={animationsEnabled ? "visible" : undefined}
          viewport={revealViewport}
          variants={fadeInUp}
          className="mb-8 md:mb-10"
        >
          <div className="mb-5 flex items-center gap-4">
            <p className="shrink-0 text-base font-semibold tracking-wide sm:text-lg md:text-[1.25rem] text-oboya-blue-dark">
              {pickLocalized(data.eyebrow, locale)}
            </p>
            <div className="h-px flex-1 bg-oboya-blue-dark/25" aria-hidden />
            {data.ctaHref && sectionCta && data.ctaHref !== slide.href ? (
              <Link
                href={data.ctaHref}
                className="shrink-0 text-sm font-semibold text-oboya-blue underline underline-offset-4 hover:text-oboya-blue-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-oboya-blue-light sm:text-base"
              >
                {sectionCta}
              </Link>
            ) : null}
          </div>
          {sectionTitle ? (
            <h2 className="max-w-3xl font-display text-[clamp(1.5rem,3vw,2.25rem)] font-light leading-[1.25] tracking-tight text-oboya-blue-dark text-balance">
              {sectionTitle}
            </h2>
          ) : null}
        </motion.div>

        <div
          ref={wrapperRef}
          className="relative overflow-hidden rounded-2xl touch-pan-y"
          onPointerEnter={(e) => e.pointerType === "mouse" && setHovered(true)}
          onPointerLeave={(e) => e.pointerType === "mouse" && setHovered(false)}
          onFocus={(e) => setFocused(e.target.matches(":focus-visible"))}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) {
              setFocused(false);
            }
          }}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <div className="relative aspect-[16/10] min-h-[20rem] w-full sm:aspect-[21/9] sm:min-h-[24rem]">
            {/* Crossfade: all slides stacked — outgoing image stays until new is opaque */}
            {items.map((item, i) => {
              const active = i === index;
              return (
                <motion.div
                  key={item.id}
                  className="absolute inset-0"
                  initial={false}
                  animate={{ opacity: active ? 1 : 0 }}
                  transition={
                    animationsEnabled ? crossfadeTransition : { duration: 0 }
                  }
                  style={{ zIndex: active ? 1 : 0 }}
                  aria-hidden={!active}
                >
                  <Image
                    src={item.image}
                    alt={pickLocalized(item.title, locale)}
                    fill
                    className="object-cover"
                    sizes="100vw"
                    priority={i === 0}
                  />
                  <div
                    className="absolute inset-0 bg-gradient-to-br from-black/70 via-black/40 to-black/60"
                    aria-hidden
                  />
                </motion.div>
              );
            })}

            {/* Title — top left */}
            <div className="absolute top-0 left-0 z-10 max-w-[min(100%,28rem)] p-6 sm:p-8 md:max-w-lg md:p-10 lg:p-12">
              <AnimatePresence mode="wait">
                <motion.h3
                  key={`${slide.id}-title`}
                  initial={animationsEnabled ? { opacity: 0, y: 10 } : false}
                  animate={{ opacity: 1, y: 0 }}
                  exit={animationsEnabled ? { opacity: 0, y: -8 } : undefined}
                  transition={animationsEnabled ? contentSwapTransition : { duration: 0 }}
                  className="font-display text-[clamp(1.65rem,3.2vw,2.65rem)] font-light leading-[1.3] tracking-tight text-white text-balance"
                >
                  {title}
                </motion.h3>
              </AnimatePresence>
            </div>

            {/* Description — bottom / mid-right */}
            <div className="absolute right-0 bottom-[max(1rem,env(safe-area-inset-bottom))] left-auto z-10 max-w-[min(100%,30rem)] p-6 text-left sm:bottom-20 sm:p-8 md:bottom-24 md:max-w-xl md:p-10 md:text-right lg:bottom-28 lg:p-12">
              <AnimatePresence mode="wait">
                <motion.p
                  key={`${slide.id}-desc`}
                  initial={animationsEnabled ? { opacity: 0, y: 10 } : false}
                  animate={{ opacity: 1, y: 0 }}
                  exit={animationsEnabled ? { opacity: 0, y: -8 } : undefined}
                  transition={
                    animationsEnabled
                      ? { ...contentSwapTransition, delay: 0.06 }
                      : { duration: 0 }
                  }
                  className="font-body text-base leading-relaxed text-white/92 sm:text-lg md:text-[1.25rem] md:leading-[1.6]"
                >
                  {description}
                </motion.p>
              </AnimatePresence>
              {slide.href && slideCta ? (
                <Link
                  href={slide.href}
                  aria-label={`${slideCta}: ${title}`}
                  className={`mt-3 ${linkClass}`}
                >
                  {slideCta}
                </Link>
              ) : null}
            </div>

            {/* Carousel controls — bottom right */}
            <div className="absolute right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-20 flex items-center gap-2.5 sm:right-6 sm:bottom-6 md:right-8 md:bottom-8">
              <button
                type="button"
                onClick={() => go(-1)}
                aria-label={t("a11y.previousSlide")}
                className="flex size-10 items-center justify-center rounded-full border border-white/70 bg-transparent text-white transition-colors hover:bg-white/10 sm:size-11"
              >
                <ChevronLeft className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => go(1)}
                aria-label={t("a11y.nextSlide")}
                className="flex size-10 items-center justify-center rounded-full border border-white/70 bg-transparent text-white transition-colors hover:bg-white/10 sm:size-11"
              >
                <ChevronRight className="size-4" />
              </button>
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}
