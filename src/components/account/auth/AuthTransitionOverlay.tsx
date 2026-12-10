"use client";

import { createPortal } from "react-dom";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { usePathname } from "@/i18n/navigation";

let visible = false;
const listeners = new Set<() => void>();
let failsafe: ReturnType<typeof setTimeout> | undefined;
const set = (v: boolean) => {
  visible = v;
  clearTimeout(failsafe);
  if (v) failsafe = setTimeout(() => set(false), 15000);
  listeners.forEach((l) => l());
};
export const showAuthOverlay = () => set(true);
export const hideAuthOverlay = () => set(false);

const subscribe = (cb: () => void) => (listeners.add(cb), () => void listeners.delete(cb));
const mountedStore = () => () => {};

/** Full-screen "signing you in" veil. Hides on route change, on error, or via hideAuthOverlay(). */
export function AuthTransitionOverlay() {
  const t = useTranslations("account");
  const on = useSyncExternalStore(subscribe, () => visible, () => false);
  const mounted = useSyncExternalStore(mountedStore, () => true, () => false);
  const pathname = usePathname();
  const first = useRef(pathname);
  useEffect(() => {
    if (first.current === pathname) return;
    first.current = pathname;
    hideAuthOverlay();
  }, [pathname]);
  if (!mounted || !on) return null;
  return createPortal(
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[200] flex animate-in items-center justify-center bg-oboya-blue-dark/40 backdrop-blur-sm duration-200 fade-in"
    >
      <span
        aria-hidden
        className="size-12 animate-spin rounded-full border-4 border-oboya-soft-white/40 border-t-oboya-orange motion-reduce:animate-pulse motion-reduce:border-t-oboya-soft-white/40 motion-reduce:bg-oboya-orange"
      />
      <span className="sr-only">{t("login.redirecting")}</span>
    </div>,
    document.body,
  );
}
