"use client";

import Image from "next/image";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useHomeIntro } from "@/components/layout/HomeIntroGate";

interface HeroMediaProps {
  mediaType: "image" | "video";
  imageSrc: string;
  videoSrc: string | null;
  alt: string;
  includeGradients?: boolean;
}

export function HeroMediaGradients() {
  return (
    <>
      <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-black/25 to-oboya-blue-dark/92" />
      <div className="absolute inset-x-0 bottom-0 h-[14%] bg-gradient-to-b from-transparent to-oboya-blue-dark" />
    </>
  );
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState<boolean | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  return reduced;
}

type NetworkInformationLike = { saveData?: boolean; effectiveType?: string };

function readPrefersReducedData() {
  const connection = (navigator as Navigator & { connection?: NetworkInformationLike })
    .connection;
  if (!connection) return false;
  return (
    Boolean(connection.saveData) ||
    connection.effectiveType === "slow-2g" ||
    connection.effectiveType === "2g"
  );
}

const subscribeNoop = () => () => {};

/** Data Saver or a 2G-class connection: show the poster image instead of video. */
function usePrefersReducedData() {
  return useSyncExternalStore(subscribeNoop, readPrefersReducedData, () => false);
}

export const HERO_CONTROLS_ID = "hero-media-controls";

function MediaToggle({
  playing,
  playLabel,
  pauseLabel,
  errorLabel,
  showError,
  onClick,
}: {
  playing: boolean;
  playLabel: string;
  pauseLabel: string;
  errorLabel: string;
  showError: boolean;
  onClick: () => void;
}) {
  const slot = useSyncExternalStore(
    subscribeNoop,
    () => document.getElementById(HERO_CONTROLS_ID),
    () => null
  );

  const content = (
    <div className="flex flex-col items-end gap-2">
      <p role="status" aria-live="polite" className={showError ? "rounded bg-oboya-blue-dark/80 px-2 py-1 text-xs text-white" : "sr-only"}>
        {showError ? errorLabel : ""}
      </p>
      <button
        type="button"
        onClick={onClick}
        aria-label={playing ? pauseLabel : playLabel}
        className="flex size-11 items-center justify-center rounded-full border border-white/40 bg-oboya-blue-dark/70 text-white backdrop-blur-sm transition-colors hover:bg-oboya-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oboya-yellow-light"
      >
        <svg viewBox="0 0 24 24" className="size-5 fill-current" aria-hidden>
          <path d={playing ? "M6 5h4v14H6zM14 5h4v14h-4z" : "M8 5v14l11-7z"} />
        </svg>
      </button>
    </div>
  );
  return slot ? createPortal(content, slot) : null;
}

function HeroMediaInner({
  mediaType,
  imageSrc,
  videoSrc,
  alt,
  includeGradients = true,
}: HeroMediaProps) {
  const intro = useHomeIntro();
  const markHeroReady = intro?.markHeroReady;
  const motionPref = usePrefersReducedMotion();
  const reducedMotion = motionPref === true;
  const motionKnown = motionPref !== null;
  const reducedData = usePrefersReducedData();
  const videoRef = useRef<HTMLVideoElement>(null);
  const notified = useRef(false);
  const [showVideo, setShowVideo] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [userPlayed, setUserPlayed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [playError, setPlayError] = useState(false);
  const t = useTranslations("hero");

  const videoAvailable =
    mediaType === "video" && Boolean(videoSrc) && !reducedData && !videoFailed;
  const wantsVideo =
    videoAvailable && motionKnown && !reducedMotion && !autoplayBlocked;
  const showControl =
    videoAvailable && (reducedMotion || autoplayBlocked || userPlayed);
  const canShowVideo = !reducedMotion || userPlayed;

  // Reduced motion: never play on its own.
  useEffect(() => {
    if (reducedMotion && !userPlayed) videoRef.current?.pause();
  }, [reducedMotion, userPlayed]);

  const onToggle = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    if (!el.paused) {
      el.pause();
      return;
    }
    el.muted = true;
    setPlayError(false);
    el.play().then(
      () => {
        setUserPlayed(true);
        setShowVideo(true);
        setAutoplayBlocked(false);
      },
      () => setPlayError(true)
    );
  }, []);

  const notifyReady = useCallback(() => {
    if (notified.current) return;
    notified.current = true;
    markHeroReady?.();
  }, [markHeroReady]);

  const [imageSettled, setImageSettled] = useState(false);
  const onImageSettled = useCallback(() => setImageSettled(true), []);

  // Settled is tracked as state: the image may finish loading while video is
  // still wanted, and wantsVideo can flip afterwards (failure, Data Saver).
  useEffect(() => {
    if (!wantsVideo && (imageSettled || !imageSrc)) notifyReady();
  }, [wantsVideo, imageSettled, imageSrc, notifyReady]);

  useEffect(() => {
    if (!wantsVideo || !videoSrc) return;
    const el = videoRef.current;
    if (!el) return;

    let cancelled = false;
    let finished = false;

    const finish = async () => {
      if (cancelled || finished) return;
      finished = true;
      try {
        el.muted = true;
        await el.play();
        if (cancelled) return;
        setShowVideo(true);
        notifyReady();
      } catch {
        if (cancelled) return;
        setAutoplayBlocked(true);
        setShowVideo(false);
        notifyReady();
      }
    };

    if (el.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
      void finish();
    } else {
      el.addEventListener("canplaythrough", finish, { once: true });
      el.addEventListener("canplay", finish, { once: true });
    }

    return () => {
      cancelled = true;
      el.removeEventListener("canplaythrough", finish);
      el.removeEventListener("canplay", finish);
    };
  }, [wantsVideo, videoSrc, notifyReady]);

  const showImage =
    Boolean(imageSrc) &&
    (mediaType === "image" || !videoAvailable || !showVideo);

  return (
    <div className="absolute inset-0 size-full min-h-full bg-oboya-blue-dark">
      {showImage ? (
        <Image
          src={imageSrc}
          alt={alt}
          fill
          priority
          className="size-full object-cover object-center"
          sizes="100vw"
          onLoad={onImageSettled}
          onError={onImageSettled}
        />
      ) : null}

      {videoAvailable && videoSrc ? (
        <video
          ref={videoRef}
          className={`absolute inset-0 size-full object-cover object-center transition-opacity duration-500 ${
            showVideo ? "opacity-100" : "opacity-0"
          }`}
          src={videoSrc}
          muted
          loop
          playsInline
          autoPlay={motionKnown && !reducedMotion}
          preload={motionKnown && !reducedMotion ? "auto" : "metadata"}
          aria-hidden
          tabIndex={-1}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onPlaying={() => {
            if (!canShowVideo) return;
            setShowVideo(true);
            notifyReady();
          }}
          onError={() => {
            setVideoFailed(true);
            setShowVideo(false);
            notifyReady();
          }}
        />
      ) : null}

      {includeGradients ? <HeroMediaGradients /> : null}

      {showControl ? (
        <MediaToggle
          playing={playing}
          playLabel={t("playVideo")}
          pauseLabel={t("pauseVideo")}
          errorLabel={t("playVideoError")}
          showError={playError}
          onClick={onToggle}
        />
      ) : null}
    </div>
  );
}

/** Remount on media change so local play state resets without sync setState-in-effect. */
export function HeroMedia(props: HeroMediaProps) {
  return (
    <HeroMediaInner
      key={`${props.mediaType}:${props.videoSrc ?? ""}:${props.imageSrc}`}
      {...props}
    />
  );
}
