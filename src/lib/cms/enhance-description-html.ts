import { sanitizeRichHtml } from "@/lib/cms/sanitize-rich-html.core";

const MAX_HEIGHT_RATIO = 0.65;
const MAX_HEIGHT_PX = 560;

function fitDescriptionImages(container: HTMLElement) {
  const maxW = container.clientWidth;
  if (maxW <= 0) return;

  const maxH = Math.min(window.innerHeight * MAX_HEIGHT_RATIO, MAX_HEIGHT_PX);

  container.querySelectorAll<HTMLImageElement>("img.product-description-image, img").forEach((img) => {
    if (img.hasAttribute("data-fixed-width")) return;
    const apply = () => {
      const naturalWidth = img.naturalWidth;
      const naturalHeight = img.naturalHeight;
      if (!naturalWidth || !naturalHeight) return;

      const scale = Math.min(1, maxW / naturalWidth, maxH / naturalHeight);

      if (scale < 1) {
        img.style.width = `${Math.round(naturalWidth * scale)}px`;
        img.style.height = `${Math.round(naturalHeight * scale)}px`;
        img.style.maxWidth = "100%";
      } else {
        img.style.width = "";
        img.style.height = "";
        img.style.maxWidth = "";
      }
    };

    if (img.complete) {
      apply();
      return;
    }

    img.addEventListener("load", apply, { once: true });
  });
}

/**
 * Sanitizes and prepares description HTML for display in one sanitize-html pass
 * (no regex attribute rewriting). Only widths written by the resize editor
 * (`data-width`) are honoured; legacy images keep the fit + height cap.
 */
export function sanitizeDescriptionForDisplay(html: string, expandLabel: string): string {
  return sanitizeRichHtml(html, { expandLabel });
}

export function bindDescriptionImageFit(container: HTMLElement) {
  const run = () => fitDescriptionImages(container);
  run();

  const resizeObserver = new ResizeObserver(run);
  resizeObserver.observe(container);
  window.addEventListener("resize", run);

  return () => {
    resizeObserver.disconnect();
    window.removeEventListener("resize", run);
  };
}
