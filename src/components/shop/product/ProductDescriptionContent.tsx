"use client";

import { useEffect, useMemo, useState, type KeyboardEvent, type MouseEvent } from "react";
import { useTranslations } from "next-intl";
import { ImageLightbox } from "@/components/ui/image-lightbox";
import { sanitizeDescriptionForDisplay } from "@/lib/cms/enhance-description-html";
import { useDescriptionImageFit } from "@/lib/shop/use-description-image-fit";
import { cn } from "@/lib/utils";

interface ProductDescriptionContentProps {
  html: string;
  fallbackHtml?: string;
  className?: string;
  title?: string;
}

export function ProductDescriptionContent({
  html,
  fallbackHtml = "",
  className,
  title,
}: ProductDescriptionContentProps) {
  const t = useTranslations("shop");
  const heading = title ?? t("productInformation");
  const content = useMemo(() => {
    const expandLabel = t("expandImage");
    const primary = sanitizeDescriptionForDisplay(html, expandLabel);
    return primary.trim() ? primary : sanitizeDescriptionForDisplay(fallbackHtml, expandLabel);
  }, [html, fallbackHtml, t]);

  const contentRef = useDescriptionImageFit(content);

  // Images inside links keep the link behaviour: no button role, not focusable.
  useEffect(() => {
    contentRef.current?.querySelectorAll("a img[role='button']").forEach((img) => {
      img.removeAttribute("role");
      img.removeAttribute("tabindex");
      img.removeAttribute("aria-label");
    });
  }, [content, contentRef]);

  const [zoom, setZoom] = useState<{ src: string; alt: string } | null>(null);

  const imageFrom = (target: EventTarget) =>
    target instanceof HTMLImageElement && !target.closest("a") ? target : null;
  const openImage = (img: HTMLImageElement | null) => {
    if (img?.src) setZoom({ src: img.currentSrc || img.src, alt: img.alt });
  };
  const onClick = (event: MouseEvent) => openImage(imageFrom(event.target));
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const img = imageFrom(event.target);
    if (!img) return;
    event.preventDefault();
    openImage(img);
  };

  if (!content.trim()) return null;

  return (
    <section className={cn("product-description-content", className)}>
      {heading ? (
        <h2 className="font-display text-lg font-semibold text-oboya-blue-dark">{heading}</h2>
      ) : null}
      <div
        ref={contentRef}
        onClick={onClick}
        onKeyDown={onKeyDown}
        className={cn(
          "rich-text-content max-w-none overflow-x-hidden text-oboya-blue-dark/80 [&_a]:text-oboya-green [&_img]:my-6 [&_hr]:my-8 [&_.product-description-image[data-align='left']]:mr-auto [&_.product-description-image[data-align='left']]:ml-0 [&_.product-description-image[data-align='center']]:mx-auto [&_.product-description-image[data-align='right']]:ml-auto [&_.product-description-image[data-align='right']]:mr-0 [&_.product-description-image]:block [&_.product-description-image]:h-auto [&_.product-description-image]:max-h-[min(65vh,560px)] [&_.product-description-image]:w-auto [&_.product-description-image]:max-w-full [&_.product-description-image]:cursor-zoom-in [&_.product-description-image]:object-contain [&_.product-description-image[data-fixed-width]]:max-h-none",
          title ? "mt-4" : ""
        )}
        dangerouslySetInnerHTML={{ __html: content }}
      />
      <ImageLightbox src={zoom?.src ?? null} alt={zoom?.alt} onClose={() => setZoom(null)} />
    </section>
  );
}
