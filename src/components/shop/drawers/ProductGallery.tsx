"use client";

import Image from "next/image";
import { Play, Search, ZoomOut } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type SyntheticEvent,
} from "react";
import { needsUnoptimized } from "@/lib/shop/image-host";
import { buildGalleryItems } from "@/lib/shop/gallery-items";
import type { ProductVideo } from "@/lib/shop/types";
import { cn } from "@/lib/utils";

const ZOOM_SCALE = 1.8;
/** Fallback while natural size loads (portrait-ish). */
const FALLBACK_RATIO = 3 / 4;

interface ProductGalleryProps {
  images: string[];
  alt: string;
  videos?: ProductVideo[];
}

export function ProductGallery({ images, alt, videos }: ProductGalleryProps) {
  const t = useTranslations("shop");
  const locale = useLocale();
  const [active, setActive] = useState(0);
  const [zoomOn, setZoomOn] = useState(false);
  const [origin, setOrigin] = useState({ x: 50, y: 50 });
  /** width / height of the active image */
  const [ratio, setRatio] = useState<number | null>(null);
  const frameRef = useRef<HTMLDivElement>(null);

  const items = useMemo(
    () =>
      buildGalleryItems(
        images.length > 0 || (videos?.length ?? 0) > 0
          ? images
          : ["/assets/world-map.svg"],
        videos,
        locale,
      ),
    [images, videos, locale],
  );
  const item = items[Math.min(active, items.length - 1)];
  const video = item?.type === "video" ? item : null;
  const src = item?.type === "image" ? item.src : "";
  const aspect = video ? 16 / 9 : ratio && ratio > 0 ? ratio : FALLBACK_RATIO;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset gallery state when the image set changes
    setActive(0);
    setZoomOn(false);
    setOrigin({ x: 50, y: 50 });
  }, [images]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset zoom when the active image changes
    setZoomOn(false);
    setOrigin({ x: 50, y: 50 });
  }, [active]);

  // Ratio comes from the optimized image itself (resizing keeps proportions),
  // so the full-size original is never downloaded just to measure it.
  const onImageLoad = useCallback((event: SyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth: w, naturalHeight: h } = event.currentTarget;
    if (w > 0 && h > 0) setRatio(w / h);
  }, []);

  const updateOrigin = useCallback((clientX: number, clientY: number) => {
    const frame = frameRef.current;
    if (!frame) return;
    const rect = frame.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.min(
      100,
      Math.max(0, ((clientX - rect.left) / rect.width) * 100),
    );
    const y = Math.min(
      100,
      Math.max(0, ((clientY - rect.top) / rect.height) * 100),
    );
    setOrigin({ x, y });
  }, []);

  return (
    <div className="space-y-3">
      <div
        ref={frameRef}
        className={cn(
          "relative mx-auto w-full overflow-hidden rounded-lg bg-oboya-soft-white",
          "[--gallery-max-h:min(38vh,16.5rem)] sm:[--gallery-max-h:min(42vh,20rem)] md:[--gallery-max-h:min(70vh,36rem)]",
          zoomOn && "cursor-crosshair",
        )}
        style={{
          aspectRatio: String(aspect),
          maxHeight: "var(--gallery-max-h)",
          maxWidth: `min(100%, calc(var(--gallery-max-h) * ${aspect}))`,
        }}
        onPointerMove={(event) => {
          if (!zoomOn) return;
          updateOrigin(event.clientX, event.clientY);
        }}
      >
        {video ? (
          video.kind === "file" ? (
            <video
              key={video.id}
              src={video.src}
              title={video.title || alt}
              controls
              playsInline
              preload="metadata"
              className="absolute inset-0 size-full bg-black object-contain"
            />
          ) : (
            <iframe
              key={video.id}
              src={video.src}
              title={video.title || alt}
              loading="lazy"
              allow="fullscreen; picture-in-picture; encrypted-media"
              sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              className="absolute inset-0 size-full border-0 bg-black"
            />
          )
        ) : (
          <Image
            src={src}
            alt={alt}
            fill
            priority
            unoptimized={needsUnoptimized(src)}
            sizes="(max-width: 640px) 100vw, 36rem"
            className="object-contain object-center will-change-transform"
            onLoad={onImageLoad}
            onError={() => setRatio(FALLBACK_RATIO)}
            style={
              zoomOn
                ? {
                    transform: `scale(${ZOOM_SCALE})`,
                    transformOrigin: `${origin.x}% ${origin.y}%`,
                    transition: "transform 150ms ease-out",
                  }
                : { transition: "none" }
            }
            draggable={false}
          />
        )}

        {!video && (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              setZoomOn((prev) => {
                const next = !prev;
                if (next) {
                  updateOrigin(event.clientX, event.clientY);
                } else {
                  setOrigin({ x: 50, y: 50 });
                }
                return next;
              });
            }}
            aria-pressed={zoomOn}
            aria-label={zoomOn ? t("zoomDisable") : t("zoomEnable")}
            className={cn(
              "absolute right-2.5 bottom-2.5 z-10 inline-flex size-9 items-center justify-center rounded-full border shadow-sm transition-colors",
              zoomOn
                ? "border-oboya-green bg-oboya-green text-oboya-blue-dark"
                : "border-border/70 bg-white/95 text-oboya-blue-dark hover:border-oboya-green/50 hover:text-oboya-green",
            )}
          >
            {zoomOn ? (
              <ZoomOut className="size-4" aria-hidden />
            ) : (
              <Search className="size-4" aria-hidden />
            )}
          </button>
        )}
      </div>

      {items.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {items.map((entry, index) => {
            const thumb = entry.type === "image" ? entry.src : entry.thumb;
            return (
              <button
                key={`${entry.type === "image" ? entry.src : entry.id}-${index}`}
                type="button"
                onClick={() => setActive(index)}
                aria-label={
                  entry.type === "video"
                    ? t("playVideo", {
                        title: entry.title || t("videoFallbackTitle"),
                      })
                    : undefined
                }
                className={cn(
                  "relative size-14 shrink-0 overflow-hidden rounded-md border-2 bg-oboya-soft-white transition-colors",
                  active === index
                    ? "border-oboya-green"
                    : "border-transparent opacity-70 hover:opacity-100",
                )}
              >
                {thumb ? (
                  <Image
                    src={thumb}
                    alt=""
                    fill
                    unoptimized={needsUnoptimized(thumb)}
                    className="object-contain object-center"
                    sizes="56px"
                  />
                ) : null}
                {entry.type === "video" && (
                  <span className="absolute inset-0 flex items-center justify-center bg-oboya-blue-dark/30">
                    <Play
                      className="size-5 fill-white text-white"
                      aria-hidden
                    />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
