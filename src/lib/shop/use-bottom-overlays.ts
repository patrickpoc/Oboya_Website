"use client";

import { useEffect, useState } from "react";

/** Set by the PDP sticky action bar while mounted (px height); 0 elsewhere. */
export const SHOP_ACTION_BAR_VAR = "--shop-action-bar";

/**
 * True while the cookie consent banner (`[data-cookie-consent]`) is in the DOM,
 * so fixed shop bars can step aside instead of covering its buttons.
 */
export function useCookieConsentVisible(): boolean {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const check = () => setVisible(Boolean(document.querySelector("[data-cookie-consent]")));
    check();
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  return visible;
}

/** Publishes the action bar height as a CSS variable on <html> while mounted. */
export function useShopActionBarVar(heightPx: number, active = true) {
  useEffect(() => {
    if (!active) return;
    const root = document.documentElement;
    root.style.setProperty(SHOP_ACTION_BAR_VAR, `${heightPx}px`);
    return () => {
      root.style.removeProperty(SHOP_ACTION_BAR_VAR);
    };
  }, [heightPx, active]);
}
