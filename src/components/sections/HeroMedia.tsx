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

type NetworkInformationLike = { saveData?: boolean; effectiveType?: string };

function readPrefersReducedData() {
  const connection = (navigator as Navigator & { connection?: NetworkInformationLike })
    .connection;
  return (
    Boolean(connection?.saveData) ||
    connection?.effectiveType === "slow-2g" ||
    connection?.effectiveType === "2g"
  );
}

const VIDEO_READY_TIMEOUT_MS = 8000;

const subscribeNoop = () => () => {};

/** Data Saver or a 2G connection: show the image instead of video. */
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
  const showControl = videoAvailable && (autoplayBlocked || userPlayed);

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

  // Video is the hero: the intro screen waits for canplay/playing. If the
  // connection is too slow, reveal the site with the image after a timeout and
  // keep loading: the video fades in whenever it becomes playable.
  useEffect(() => {
    if (!videoAvailable) {
      notifyReady();
      return;
    }
    const timer = window.setTimeout(notifyReady, VIDEO_READY_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [videoAvailable, notifyReady]);

  const onCanPlay = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = true;
    el.play().then(
      () => {
        setShowVideo(true);
        notifyReady();
      },
      () => {
        setAutoplayBlocked(true);
        setShowVideo(false);
        notifyReady();
      }
    );
  }, [notifyReady]);

  // The SSR'd <video> may reach canplay before hydration attaches handlers.
  useEffect(() => {
    if (videoAvailable && (videoRef.current?.readyState ?? 0) >= 3) onCanPlay();
  }, [videoAvailable, onCanPlay]);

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
          preload="auto"
          autoPlay
          aria-hidden
          tabIndex={-1}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onCanPlay={onCanPlay}
          onPlaying={() => {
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
