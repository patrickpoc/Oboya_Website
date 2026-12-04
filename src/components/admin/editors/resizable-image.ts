/** Shared drag-to-resize config for TipTap Image extensions (aspect ratio kept, min 80px). */
export const IMAGE_RESIZE_OPTIONS = {
  enabled: true,
  directions: ["top-left", "top-right", "bottom-left", "bottom-right"] as (
    | "top-left"
    | "top-right"
    | "bottom-left"
    | "bottom-right"
  )[],
  minWidth: 80,
  minHeight: 80,
  alwaysPreserveAspectRatio: true,
};

/**
 * TipTap attribute that mirrors the resized `width` into `data-width`, the only
 * width the public description renderer trusts.
 */
export const DATA_WIDTH_ATTRIBUTE = {
  default: null,
  parseHTML: (element: HTMLElement) => element.getAttribute("data-width") ?? element.getAttribute("width"),
  renderHTML: (attributes: Record<string, unknown>) => {
    const width = Number.parseFloat(String(attributes.width ?? ""));
    return Number.isFinite(width) && width > 0 ? { "data-width": String(Math.round(width)) } : {};
  },
};
