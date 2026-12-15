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

/** Height of the cookie banner plus its bottom gap (px) as `--cookie-banner-h` on <html>; 0 once dismissed. */
export const COOKIE_BANNER_VAR = "--cookie-banner-h";

export function useCookieBannerOffsetVar() {
  useEffect(() => {
    const root = document.documentElement;
    let resizeObserver: ResizeObserver | null = null;
    const apply = (el: Element | null) => {
      const h = el ? Math.round(el.getBoundingClientRect().height) + 12 : 0;
      root.style.setProperty(COOKIE_BANNER_VAR, `${h}px`);
    };
    const sync = () => {
      const el = document.querySelector("[data-cookie-consent]");
      resizeObserver?.disconnect();
      if (el) {
        resizeObserver = new ResizeObserver(() => apply(el));
        resizeObserver.observe(el);
      }
      apply(el);
    };
    sync();
    const mutation = new MutationObserver(sync);
    mutation.observe(document.body, { childList: true, subtree: true });
    return () => {
      mutation.disconnect();
      resizeObserver?.disconnect();
      root.style.removeProperty(COOKIE_BANNER_VAR);
    };
  }, []);
}
