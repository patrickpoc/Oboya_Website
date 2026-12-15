"use client";

import { LEAD_CLASS, TITLE_CLASS } from "@/components/ui/typography";
import Image from "next/image";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ChevronLeft,
  ChevronRight,
  Leaf,
  Package,
  ShoppingCart,
  Sprout,
  Store,
  Truck,
  Wheat,
  type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { pickLocalized } from "@/lib/cms/utils";
import type { HomepageSettings } from "@/lib/cms/repositories/homepage-repository";
import { describeArc } from "@/lib/geometry/arc";
import { cn } from "@/lib/utils";

const ICONS: Record<string, LucideIcon> = {
  propagation: Sprout,
  growing: Leaf,
  harvest: Wheat,
  packaging: Package,
  logistics: Truck,
  retail: Store,
  pos: ShoppingCart,
};

const SWIPE_THRESHOLD = 48;
const SPRING_MS = 700;
const WRAP_MS = 1225; // ~1.75 steps
const COMPACT_PX = 430; // below this only the active pill shows its label
const PILL_HALF_H = 24;
const PILL_GAP = 10;

function wrap(index: number, count: number) {
  return ((index % count) + count) % count;
}

/** Ecosystem journey: arc of stage pills around a half-circle photo, driven only by prev/next. */
export function HomeEcosystemSection({
  data,
  locale,
  animationsEnabled,
}: {
  data: HomepageSettings["homeEcosystem"];
  locale: string;
  animationsEnabled: boolean;
}) {
  const t = useTranslations("homeEcosystem");
  const reduceMotion = useReducedMotion();
  const still = Boolean(reduceMotion) || !animationsEnabled;
  const frameRef = useRef<HTMLDivElement>(null);
  const pointerStartX = useRef<number | null>(null);
  const locked = useRef(false);
  const lockTimer = useRef<number | undefined>(undefined);
  const [width, setWidth] = useState(0);
  const [state, setState] = useState({ active: 0, prev: 0, wrapping: false, dir: 1 });
  const pillRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [dims, setDims] = useState<{ w: number[]; h: number; hMin: number; hMax: number } | null>(null);

  const pick = (v: HomepageSettings["homeEcosystem"]["title"]) => pickLocalized(v, locale);
  const stages = data.stages;
  const count = stages.length;
  const half = Math.floor(count / 2);
  // Linear (no wrap-around): earlier stages sit left of the active one, later stages right.
  const slot = (i: number, a: number) => i - a;
  const { active, prev } = state;
  const isLast = active === count - 1;
  const openingLine = pick(data.openingLine).trim();
  const slogan = pick(data.slogan).trim();
  const showSlogan = Boolean(slogan) && slogan.toLowerCase() !== openingLine.toLowerCase();
  const bodyP3 = data.bodyP3;
  const bodyParagraphs = [pick(data.bodyP1), pick(data.bodyP2), bodyP3 ? pick(bodyP3) : ""].filter(
    (p, i) => i < 2 || p.trim(),
  );

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const update = () => setWidth(frame.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(frame);
    return () => {
      observer.disconnect();
      window.clearTimeout(lockTimer.current);
    };
  }, []);

  // Measure real pill boxes (layout size, unaffected by rotation) so spacing adapts to labels.
  useLayoutEffect(() => {
    const measure = () => {
      const els = pillRefs.current.slice(0, count);
      if (els.some((e) => !e)) return;
      const w = els.map((e) => e!.offsetWidth);
      const hs = els.map((e) => e!.offsetHeight);
      const h = Math.max(...hs);
      const hMin = Math.min(...hs);
      setDims((p) => (p && p.h === h && p.hMin === hMin && p.w.every((x, i) => x === w[i]) ? p : { w, h, hMin, hMax: h }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    pillRefs.current.forEach((e) => e && ro.observe(e));
    void document.fonts?.ready.then(measure);
    return () => ro.disconnect();
  }, [width, locale, count, stages]);

  const goTo = useCallback(
    (next: number) => {
      if (locked.current || count < 2) return;
      if (!still) {
        locked.current = true;
        const ms = Math.abs(next - active) === count - 1 ? WRAP_MS : SPRING_MS;
        lockTimer.current = window.setTimeout(() => {
          locked.current = false;
          setState((s) => (s.wrapping ? { ...s, wrapping: false } : s));
        }, ms);
      }
      setState((s) => {
        if (next === s.active) return s;
        // Wrap: leaving pills keep rotating out of one arc end while entering ones come in from the other.
        const isWrap = Math.abs(next - s.active) === count - 1;
        const dir = next < s.active ? -1 : 1;
        return { active: next, prev: s.active, wrapping: isWrap && !still, dir };
      });
    },
    [count, still, active],
  );
  const go = useCallback(
    (dir: 1 | -1) => goTo(wrap(active + dir, count)),
    [goTo, active, count],
  );

  const m = useMemo(() => {
    const w = Math.max(width, 320);
    const wide = w >= 1024;
    const compact = w <= COMPACT_PX;
    const rad = Math.PI / 180;
    const R0 = Math.min(0.375 * w, 500);
    const baseStep = compact ? 18 : 27;
    // Same composition on every width: arc, dome and halo scale with the frame width.
    const photoFor = (R: number) => R * 0.6875;
    const haloFor = (R: number) => photoFor(R) + 0.0667 * R;

    // Per-slot angles (index = |slot|), content-aware: each pair keeps a clear gap at every stage.
    // Compact: only the active (slot 0) pill is wide; the others are icon-only circles.
    const pw = (idx: number, k: number) =>
      compact && dims ? (k === 0 ? Math.max(...dims.w) : Math.min(...dims.w)) : dims!.w[idx];
    const ph = (k: number) => (compact && dims ? (k === 0 ? dims.hMax : dims.hMin) : dims!.h);
    const gap = compact ? 5 : PILL_GAP;
    const layout = (R: number, r: number, haloK: number) => {
      if (!dims) return null;
      const angles = [0];
      for (let k = 0; k < r; k++) {
        let t = angles[k] + Math.max(baseStep, 0.5);
        for (; t <= 90; t += 0.5) {
          let good = true;
          for (let a = 0; a < count && good; a++) {
            for (const sg of [1, -1]) {
              const wi = pw(wrap(a + sg * k, count), k);
              const wj = pw(wrap(a + sg * (k + 1), count), k + 1);
              const dx = R * (Math.sin(t * rad) - Math.sin(angles[k] * rad));
              const dy = R * (Math.cos(angles[k] * rad) - Math.cos(t * rad));
              if (dx < (wi + wj) / 2 + gap && dy < ph(k) + gap) good = false;
            }
          }
          if (good) break;
        }
        if (t > 90) return null;
        angles.push(t);
      }
      // Every resting pill: inside the viewport, above the slogan bar, clear of the halo.
      const haloR = haloFor(R) * haloK;
      for (let a = 0; a < count; a++) {
        for (let k = -r; k <= r; k++) {
          const wi = pw(wrap(a + k, count), Math.abs(k));
          const th = angles[Math.abs(k)] * rad;
          const cx = R * Math.sin(th);
          const cy = R * Math.cos(th);
          if (cx + wi / 2 > w / 2 - (wide ? 8 : 3)) return null;
          const hk = ph(Math.abs(k));
          if (cy < hk / 2 + (wide ? 12 : 1)) return null;
          if (Math.hypot(Math.max(cx - wi / 2, 0), cy - hk / 2) < haloR + 4) return null;
        }
      }
      return angles;
    };

    // Widest visible set that fits (7, else 5, else 3); .
    let R = R0;
    let reach = 1;
    let angles = [0, baseStep];
    search: for (let r = Math.min(half, 3); r >= 1; r--) {
      // Narrow frames: let pills overlap the dome halo slightly rather than shrink the dome.
      for (const haloK of wide ? [1] : [0.94, 0.85, 0.75, 0.65, 0.55]) {
        const found = layout(R0, r, haloK);
        if (found) {
          R = R0;
          reach = r;
          angles = found;
          break search;
        }
      }
    }
    if (!dims) reach = half;
    const angleOf = (s: number) => {
      const k = Math.abs(s);
      const last = angles.length - 1;
      const deg = k <= last ? angles[k] : angles[last] + (k - last) * Math.max(angles[last] - angles[last - 1], 15);
      return s < 0 ? -deg : deg;
    };
    const photoR = photoFor(R);
    const haloR = haloFor(R);
    const height = R + (dims ? dims.hMax / 2 : PILL_HALF_H) + 16;
    const arc = describeArc(w / 2, height, R, -90, 90);
    return { w, R, angleOf, photoR, haloR, reach, height, arc };
  }, [width, half, dims, count]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight") go(1);
    else if (e.key === "ArrowLeft") go(-1);
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const start = pointerStartX.current;
    pointerStartX.current = null;
    if (start == null) return;
    const delta = e.clientX - start;
    if (Math.abs(delta) < SWIPE_THRESHOLD) return;
    go(delta < 0 ? 1 : -1);
  };

  const activeStage = stages[active];
  const label = (i: number) => pick(stages[i].label);
  const spring = still
    ? { duration: 0 }
    : ({ type: "spring", duration: SPRING_MS / 1000, bounce: 0.12 } as const);

  const navBtn =
    "flex size-9 items-center sm:size-12 justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80";

  return (
    <section
      aria-label={t("ariaLabel")}
      data-eco-active={activeStage?.id}
      className="relative z-10 overflow-x-clip bg-oboya-blue-dark pt-8 lg:pt-10"
    >
      <div
        ref={frameRef}
        className="relative mx-auto w-full max-w-[var(--container-max)] touch-pan-y [container-type:inline-size]"
        onPointerDown={(e) => {
          pointerStartX.current = e.clientX;
        }}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          pointerStartX.current = null;
        }}
      >
        {activeStage && width > 0 && width < 640 ? (
          // Phones: the arc is too tight for readable labels. Show the active stage with its two
          // neighbours (icons only) in one row, and give the photo the room.
          <div className="flex flex-col items-center gap-4 px-[var(--container-padding)] pb-6">
            <ol className="m-0 flex w-full list-none items-center justify-center gap-2 p-0">
              {[-1, 0, 1].map((offset) => {
                const i = wrap(active + offset, count);
                const Icon = ICONS[stages[i].id] ?? Sprout;
                const isActive = offset === 0;
                return (
                  <li key={`${offset}-${stages[i].id}`} className={cn(isActive ? "min-w-0 shrink" : "shrink-0")} aria-current={isActive ? "step" : undefined}>
                    <button
                      type="button"
                      onClick={() => goTo(i)}
                      aria-label={label(i)}
                      title={label(i)}
                      className={cn(
                        "flex min-h-11 max-w-full items-center gap-2 rounded-full p-1 text-sm font-semibold text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80",
                        isActive
                          ? "bg-oboya-blue-light pr-4 text-oboya-blue-dark shadow-[0_0_24px_color-mix(in_srgb,var(--oboya-blue-light)_50%,transparent)]"
                          : "bg-oboya-blue",
                      )}
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-oboya-blue-dark">
                        <Icon className="size-[18px] text-oboya-green-light" strokeWidth={2} aria-hidden />
                      </span>
                      {isActive ? <span className="min-w-0 truncate">{label(i)}</span> : null}
                    </button>
                  </li>
                );
              })}
            </ol>

            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-oboya-blue">
              <AnimatePresence initial={false}>
                <motion.div
                  key={activeStage.id}
                  className="absolute inset-0"
                  initial={still ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: still ? 0 : 0.5, ease: "easeOut" }}
                >
                  <Image
                    src={activeStage.image}
                    alt={label(active)}
                    fill
                    className="object-cover"
                    sizes="100vw"
                    priority={active === 0}
                  />
                </motion.div>
              </AnimatePresence>
              <div
                role="group"
                aria-label={t("controls")}
                onKeyDown={onKeyDown}
                className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 gap-2"
              >
                <button
                  type="button"
                  onClick={() => go(-1)}
                  aria-label={t("prev")}
                  className={cn(navBtn, "size-11 bg-white text-oboya-blue-dark shadow-md hover:bg-white/85")}
                >
                  <ChevronLeft className="size-6" strokeWidth={2.25} aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => go(1)}
                  aria-label={isLast ? t("restart", { label: label(0) }) : t("next")}
                  className={cn(navBtn, "size-11 bg-white text-oboya-blue-dark shadow-md hover:bg-white/85")}
                >
                  <ChevronRight className="size-6" strokeWidth={2.25} aria-hidden />
                </button>
              </div>
            </div>
            <p className="text-xs font-medium text-white/60" aria-hidden>
              {active + 1} / {count}
            </p>
            <p className="sr-only" aria-live="polite">
              {t("stageStatus", { label: label(active), current: active + 1, total: count })}
            </p>
          </div>
        ) : activeStage ? (
          <div
            style={
              {
                ...(width ? { height: m.height } : null),
                "--eco-fs": "clamp(9px, calc(9px + (100cqw - 320px) * 0.0071), 14px)",
              } as React.CSSProperties
            }
            className={cn(
              "relative z-0 [clip-path:inset(-200px_-200px_0_-200px)] h-[calc(46cqw+40px)] w-full lg:h-[calc(min(37.5cqw,500px)+40px)]",
              !width && "invisible",
            )}
          >
            <svg
              className="pointer-events-none absolute inset-0 size-full overflow-visible"
              viewBox={`0 0 ${m.w} ${m.height}`}
              aria-hidden
            >
              <path
                d={m.arc}
                fill="none"
                stroke="var(--oboya-green)"
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            </svg>

            {/* Halo + half-circle photo, flat base on the chord */}
            <div
              className="pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 rounded-t-full bg-oboya-blue/35"
              style={{ width: m.haloR * 2, height: m.haloR }}
              aria-hidden
            />
            <div
              className="absolute bottom-0 left-1/2 -translate-x-1/2 overflow-hidden rounded-t-full bg-oboya-blue-dark"
              style={{ width: m.photoR * 2, height: m.photoR }}
            >
              <AnimatePresence initial={false}>
                <motion.div
                  key={activeStage.id}
                  className="absolute inset-0"
                  initial={still ? false : { opacity: 0, scale: 1.04 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: still ? 0 : 0.6, ease: "easeOut" }}
                >
                  <Image
                    src={activeStage.image}
                    alt={label(active)}
                    fill
                    className="object-cover"
                    sizes="(max-width: 768px) 80vw, 720px"
                    priority={active === 0}
                  />
                  <div
                    className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_100%,color-mix(in_srgb,var(--oboya-blue-dark)_35%,transparent),transparent_70%)]"
                    aria-hidden
                  />
                </motion.div>
              </AnimatePresence>
            </div>

            <ol className="absolute inset-0 m-0 list-none p-0">
              {stages.map((stage, i) => {
                const s = slot(i, active);
                const angle = m.angleOf(s);
                const visible = Math.abs(s) <= m.reach;
                const Icon = ICONS[stage.id] ?? Sprout;
                const isActive = s === 0;
                const shown = visible;
                const oldVisible = Math.abs(i - prev) <= m.reach;
                // Wrap keyframes: [old slot, out past the exiting end, in from the entering end, new slot].
                const D = 50;
                const E = 90;
                const aOld = m.angleOf(i - prev);
                const wrapRot =
                  state.wrapping && !still
                    ? [aOld, aOld + state.dir * D, angle - state.dir * E, angle]
                    : null;
                const wrapOpacity = [oldVisible ? 1 : 0, 0, 0, visible ? 1 : 0];
                const wrapTransition = {
                  duration: WRAP_MS / 1000,
                  times: [0, 0.35, 0.4, 1],
                  ease: "easeInOut" as const,
                };
                return (
                  <motion.li
                    key={stage.id}
                    className="absolute left-1/2 size-0"
                    style={{ top: m.height }}
                    initial={{ rotate: angle }}
                    animate={{ rotate: wrapRot ?? angle }}
                    transition={wrapRot ? wrapTransition : spring}
                    aria-current={isActive ? "step" : undefined}
                  >
                    <motion.button
                      type="button"
                      onClick={() => goTo(i)}
                      tabIndex={shown ? 0 : -1}
                      aria-hidden={shown ? undefined : true}
                      ref={(el: HTMLButtonElement | null) => {
                        pillRefs.current[i] = el;
                      }}
                      className={cn(
                        "absolute left-0 flex -translate-x-1/2 -translate-y-1/2 items-center gap-[0.5em] w-max cursor-pointer rounded-l-full rounded-tr-full rounded-br-[4px] py-[3px] pl-[3px] pr-[0.8em] text-[length:var(--eco-fs)] leading-[1.15] font-semibold text-white transition-colors duration-500",
                        isActive
                          ? "bg-oboya-blue-light text-oboya-blue-dark shadow-[0_0_28px_color-mix(in_srgb,var(--oboya-blue-light)_55%,transparent)]"
                          : "bg-oboya-blue @max-[430px]:pr-[3px]",
                      )}
                      initial={{ rotate: -angle, opacity: visible ? 1 : 0 }}
                      animate={{
                        rotate: wrapRot ? wrapRot.map((a) => -a) : -angle,
                        opacity: wrapRot ? wrapOpacity : visible ? 1 : 0,
                      }}
                      transition={wrapRot ? wrapTransition : spring}
                      aria-label={label(i)}
                      title={label(i)}
                      style={{ top: -m.R, pointerEvents: shown ? undefined : "none" }}
                    >
                      <span className="flex size-[max(2.4em,18px)] shrink-0 items-center @max-[430px]:size-7 justify-center rounded-full bg-oboya-blue-dark">
                        <Icon className="size-[1.3em] text-oboya-green-light" strokeWidth={2} aria-hidden />
                      </span>
                      <span
                        className={cn(
                          "max-w-[4.4em] text-balance @4xl:max-w-none @4xl:whitespace-nowrap",
                          !isActive && "@max-[430px]:hidden",
                        )}
                      >
                        {label(i)}
                      </span>
                    </motion.button>
                  </motion.li>
                );
              })}
            </ol>

            <div
              role="group"
              aria-label={t("controls")}
              onKeyDown={onKeyDown}
              className="absolute bottom-2 left-1/2 sm:bottom-5 z-10 flex -translate-x-1/2 gap-1.5 sm:gap-3"
            >
              <button
                type="button"
                onClick={() => go(-1)}
                aria-label={t("prev")}
                className={cn(navBtn, "bg-white text-oboya-blue-dark hover:bg-white/85")}
              >
                <ChevronLeft className="size-6" strokeWidth={2.25} aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => go(1)}
                aria-label={isLast ? t("restart", { label: label(0) }) : t("next")}
                className={cn(navBtn, "bg-white text-oboya-blue-dark hover:bg-white/85")}
              >
                <ChevronRight className="size-6" strokeWidth={2.25} aria-hidden />
              </button>
            </div>

            <p className="sr-only" aria-live="polite">
              {t("stageStatus", { label: label(active), current: active + 1, total: count })}
            </p>
          </div>
        ) : null}
      </div>

      {/* Closing line bar */}
      <div className="relative z-20 bg-oboya-blue px-[var(--container-padding)] py-6 text-center md:py-8">
        <p className="mx-auto max-w-4xl font-display text-[clamp(0.975rem,1.4vw,1.125rem)] font-light leading-[1.65] text-white text-balance">
          {pick(data.closingLine1)} {pick(data.closingLine2)}
        </p>
      </div>

      <div className="mx-auto flex w-full max-w-[var(--container-max)] flex-col gap-12 px-[var(--container-padding)] py-[var(--section-y)] md:gap-14">
        {/* Header row: title and body close the section, under the plate and rail */}
        <div className="grid grid-cols-12 gap-x-6 gap-y-6">
          <h2 className={cn(TITLE_CLASS, "col-span-12 max-w-xl whitespace-pre-line text-white text-balance lg:col-span-5")}>
            {pick(data.title)}
          </h2>
          <div className="col-span-12 flex flex-col gap-4 lg:col-span-7 lg:pt-1">
            {bodyParagraphs.map((paragraph, index) => (
              <p
                key={index}
                className={cn(LEAD_CLASS, "text-white/90 text-pretty")}
              >
                {paragraph}
              </p>
            ))}
            {showSlogan ? (
              <p className="font-display text-[clamp(1rem,1.6vw,1.25rem)] font-light leading-[1.5] text-oboya-green-light">
                {slogan}
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
