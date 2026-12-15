"use client";

import dynamic from "next/dynamic";

/**
 * Loads the Noto Sans SC stylesheet only when rendered (zh-CN). A static import in the
 * locale layout made every locale ship it as render-blocking CSS.
 */
const ChineseFontFaces = dynamic(() => import("./ChineseFontFaces"));

export function ChineseFonts() {
  return <ChineseFontFaces />;
}
