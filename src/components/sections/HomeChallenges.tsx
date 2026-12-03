"use client";

import { TITLE_CLASS } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import Image from "next/image";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useTranslations } from "next-intl";
import { pickLocalized } from "@/lib/cms/utils";
import type { HomepageSettings } from "@/lib/cms/repositories/homepage-repository";

/** One duration and ease for every move (next, prev, wraps). */
const MOVE_S = 0.95;
const CAPTION_W = 300;
const FADE_S = 0.25;

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/** White caption box. */
function CaptionBox({ text, className }: { text: string; className: string }) {
  return (
    <p
      className={`w-fit rounded-md bg-white px-4 py-2.5 font-body text-base leading-snug text-oboya-blue-dark shadow-md md:text-lg ${className}`}
    >
      {text}
    </p>
  );
}

/** Greenhouse photo with a magnifying lens that moves between points via prev/next buttons. */
export function HomeChallenges({
  data,
  locale,
  animationsEnabled,
}: {
  data: HomepageSettings["challenges"];
  locale: string;
  animationsEnabled: boolean;
}) {
  const t = useTranslations("homeChallenges");
  const reduceMotion = useReducedMotion();
  const still = Boolean(reduceMotion) || !animationsEnabled;
  const frameRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [ratio, setRatio] = useState(1.5);
  const [active, setActive] = useState(0);

  const points = data.points;
  const count = points.length;
  const closingRaw = data.closingText;
  const closingText = closingRaw ? pickLocalized(closingRaw, locale).trim() : "";
  const caption = (i: number) => pickLocalized(points[i].caption, locale);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const update = () => setSize({ w: frame.clientWidth, h: frame.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  const { w, h } = size;
  const mobile = w > 0 && w < 640;
  // Outer radius ~9.5% of the width (mock: ~19% diameter), with a wide translucent ring.
  const R = mobile ? 64 : Math.round(clamp(w * 0.095, 80, 150));
  const BW = mobile ? 8 : Math.round(R * 0.18);
  const pt = points[active];
  // Photo is object-cover and x/y are % of the whole image: map through the rendered image rect.
  const scale = Math.max(w / ratio, h) || 1;
  const rw = scale * ratio;
  const rh = scale;
  const ox = (w - rw) / 2;
  const oy = (h - rh) / 2;
  const px = ox + (pt.x / 100) * rw;
  const py = oy + (pt.y / 100) * rh;

  const lensX = clamp(px, R + 8, w - R - 8);
  const lensY = clamp(py, (mobile ? 124 : h * 0.22) + R, h - R - (mobile ? 80 : 24));
  // Caption beside the lens, joined by a short horizontal line that starts on the ring's edge.
  const capDy = R * 0.3;
  const edge = Math.sqrt(R * R - capDy * capDy);
  const lineLen = Math.round(clamp(w * 0.06, 40, 100));
  const reach = edge + lineLen + CAPTION_W + 16;
  const fitsLeft = lensX - reach >= 0;
  const fitsRight = lensX + reach <= w;
  // Right of the lens for points on the left half; left of it for points further right.
  const side = (lensX > w * 0.55 && fitsLeft) || !fitsRight ? -1 : 1;
  const lineX = lensX + side * (edge + lineLen);
  const lineY = lensY + capDy;
  const mobCapW = Math.min(260, w - 32);
  const mobCapX = clamp(lensX - mobCapW / 2, 16, w - mobCapW - 16);

  // No zoom: the lens is a clear window onto the photo exactly beneath it.
  const bgSize = `${rw}px ${rh}px`;
  // Background is clipped to the padding box (inside the ring), so offset by the ring width.
  const bgPos = `${R - BW - (lensX - ox)}px ${R - BW - (lensY - oy)}px`;
  const move = still
    ? { duration: 0 }
    : { duration: MOVE_S, ease: [0.65, 0, 0.35, 1] as const };

  const step = (dir: 1 | -1) =>
    setActive((a) => (a + dir + count) % count);
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight") step(1);
    else if (e.key === "ArrowLeft") step(-1);
    else return;
    e.preventDefault();
  };

  return (
    <section className="relative overflow-hidden bg-oboya-soft-white">
      <div
        ref={frameRef}
        className="relative aspect-[4/5] w-full sm:aspect-auto sm:h-[clamp(520px,46vw,680px)]"
      >
        <Image
          src={data.image}
          alt=""
          fill
          sizes="100vw"
          quality={90}
          className="object-cover"
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalWidth && img.naturalHeight) setRatio(img.naturalWidth / img.naturalHeight);
          }}
        />
        <div className="absolute inset-0 bg-oboya-soft-white/60" aria-hidden />
        {/* White fade behind the title, as in the mock. */}
        <div
          className="absolute inset-x-0 top-0 h-[30%] bg-gradient-to-b from-white via-white/70 to-transparent"
          aria-hidden
        />

        <h2 className={cn(TITLE_CLASS, "pointer-events-none absolute inset-x-0 top-0 z-[1] mx-auto max-w-3xl whitespace-pre-line px-[var(--container-padding)] pt-10 text-center text-oboya-blue-dark text-balance md:pt-14")}>
          {pickLocalized(data.title, locale)}
        </h2>

        {w > 0 && (
          <>
            {/* Lens */}
            <motion.div
              className="pointer-events-none absolute left-0 top-0 z-[2]"
              style={{ width: R * 2, height: R * 2, marginLeft: -R, marginTop: -R }}
              initial={false}
              animate={{ x: lensX, y: lensY }}
              transition={move}
              aria-hidden
            >
              <motion.div
                className="size-full rounded-full border-solid border-[color-mix(in_oklab,var(--oboya-soft-white)_80%,var(--oboya-green-light))]/85 bg-no-repeat shadow-[0_12px_40px_rgba(1,32,63,0.18)]"
                style={{
                  backgroundImage: `url(${data.image})`,
                  backgroundOrigin: "padding-box",
                  backgroundClip: "padding-box",
                  borderWidth: BW,
                }}
                initial={false}
                animate={{ backgroundSize: bgSize, backgroundPosition: bgPos }}
                transition={move}
              />
            </motion.div>

            {/* Caption: each one is pinned to its own final position. The old one fades out in
                place, then the new one fades in (mode="wait"), so they never slide or overlap. */}
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={`${pt.id}-${mobile ? "m" : "d"}`}
                className="pointer-events-none absolute left-0 top-0 z-[2]"
                style={
                  mobile
                    ? { width: mobCapW, x: mobCapX, y: lensY + R + 10 }
                    : { width: CAPTION_W, marginLeft: side === 1 ? 0 : -CAPTION_W, x: lineX, y: lineY }
                }
                initial={still ? false : { opacity: 0 }}
                // Enter only once the lens has (nearly) reached the new point.
                animate={{
                  opacity: 1,
                  transition: { duration: still ? 0 : FADE_S, delay: still ? 0 : MOVE_S - FADE_S - 0.1 },
                }}
                exit={{ opacity: 0, transition: { duration: still ? 0 : FADE_S } }}
                aria-hidden
              >
                {!mobile && (
                  // Connector: from the ring's edge to the caption, with a dot on the ring.
                  <span
                    className={`absolute top-0 h-px bg-white ${side === 1 ? "right-full" : "left-full"}`}
                    style={{ width: lineLen }}
                  >
                    <span
                      className={`absolute top-1/2 size-2 -translate-y-1/2 rounded-full bg-white ${
                        side === 1 ? "left-0 -translate-x-1/2" : "right-0 translate-x-1/2"
                      }`}
                    />
                  </span>
                )}
                <CaptionBox
                  text={caption(active)}
                  className={
                    mobile
                      ? "mx-auto text-center"
                      : `max-w-full -translate-y-1/2 ${side === 1 ? "" : "ml-auto"}`
                  }
                />
              </motion.div>
            </AnimatePresence>
          </>
        )}

        {count > 1 && (
          <div
            role="group"
            aria-label={t("group")}
            onKeyDown={onKeyDown}
            className="absolute bottom-4 right-4 z-[3] flex gap-3 md:bottom-8 md:right-8"
          >
            <button
              type="button"
              onClick={() => step(-1)}
              aria-label={t("prev")}
              className="flex size-10 items-center justify-center rounded-full bg-white text-oboya-blue-dark shadow-md transition-colors hover:bg-oboya-soft-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-oboya-blue-dark focus-visible:ring-offset-2 md:size-12"
            >
              <ChevronLeft className="size-5" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => step(1)}
              aria-label={t("next")}
              className="flex size-10 items-center justify-center rounded-full bg-white text-oboya-blue-dark shadow-md transition-colors hover:bg-oboya-soft-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-oboya-blue-dark focus-visible:ring-offset-2 md:size-12"
            >
              <ChevronRight className="size-5" aria-hidden />
            </button>
          </div>
        )}
      </div>

      <p className="sr-only" aria-live="polite">
        {t("status", { n: active + 1, total: count, caption: caption(active) })}
      </p>

      {closingText ? (
        <div className="relative z-20 bg-oboya-blue px-[var(--container-padding)] py-6 text-center md:py-8">
          {/* Same type as the lens caption; a single line on desktop. */}
          <p className="mx-auto max-w-5xl font-body text-base leading-snug text-white max-lg:text-balance lg:max-w-none lg:whitespace-nowrap lg:text-[14px] xl:text-lg">
            {closingText}
          </p>
        </div>
      ) : null}
    </section>
  );
}
