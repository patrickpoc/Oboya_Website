import localFont from "next/font/local";

/**
 * Brand typography (Brandbook 2026):
 * - Main titles → Neue Haas Grotesk Display
 * - Subtitles & body → Plus Jakarta Display
 *
 * Files are Latin-subset WOFF2 (CJK uses Noto Sans SC). Only weights used by
 * the site are shipped; thin weights and italics were unused (italics are
 * synthesized from the roman faces, as before for Plus Jakarta).
 *
 * Each family is split in two @font-face groups sharing one family name:
 * the critical weight is preloaded, the rest load on demand (preload: false),
 * keeping the <head> at 4 font preloads (Black, Roman, Plus Jakarta 400 and 700).
 */


export const neueHaasDisplay = localFont({
  src: [{ path: "../fonts/neue-haas-display/NeueHaasDisplay-Black.woff2", weight: "900", style: "normal" }],
  variable: "--font-display",
  display: "swap",
  fallback: ["system-ui", "sans-serif"],
  declarations: [{ prop: "font-family", value: "Neue Haas Display" }],
});

export const neueHaasDisplayRoman = localFont({
  src: [{ path: "../fonts/neue-haas-display/NeueHaasDisplay-Roman.woff2", weight: "400", style: "normal" }],
  variable: "--font-display-roman",
  display: "swap",
  adjustFontFallback: "Arial",
  declarations: [{ prop: "font-family", value: "Neue Haas Display" }],
});

export const neueHaasDisplayExtra = localFont({
  src: [
    { path: "../fonts/neue-haas-display/NeueHaasDisplay-Light.woff2", weight: "300", style: "normal" },
    { path: "../fonts/neue-haas-display/NeueHaasDisplay-Medium.woff2", weight: "500", style: "normal" },
    { path: "../fonts/neue-haas-display/NeueHaasDisplay-Bold.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  preload: false,
  declarations: [{ prop: "font-family", value: "Neue Haas Display" }],
});

export const plusJakartaDisplay = localFont({
  src: [{ path: "../fonts/plus-jakarta-display/PlusJakartaDisplay-Regular.woff2", weight: "400", style: "normal" }],
  variable: "--font-body",
  display: "swap",
  fallback: ["system-ui", "sans-serif"],
  declarations: [{ prop: "font-family", value: "Plus Jakarta Display" }],
});

export const plusJakartaDisplayBold = localFont({
  src: [{ path: "../fonts/plus-jakarta-display/PlusJakartaDisplay-Bold.woff2", weight: "700", style: "normal" }],
  variable: "--font-body-bold",
  display: "swap",
  adjustFontFallback: "Arial",
  declarations: [{ prop: "font-family", value: "Plus Jakarta Display" }],
});

export const plusJakartaDisplayExtra = localFont({
  src: [
    { path: "../fonts/plus-jakarta-display/PlusJakartaDisplay-Light.woff2", weight: "300", style: "normal" },
    { path: "../fonts/plus-jakarta-display/PlusJakartaDisplay-Medium.woff2", weight: "500", style: "normal" },
  ],
  display: "swap",
  preload: false,
  declarations: [{ prop: "font-family", value: "Plus Jakarta Display" }],
});

export const fontVariables = [
  neueHaasDisplay.variable,
  plusJakartaDisplay.variable,
  neueHaasDisplayRoman.variable,
  plusJakartaDisplayBold.variable,
].join(" ");
