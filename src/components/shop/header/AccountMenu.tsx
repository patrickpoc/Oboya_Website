"use client";

import { Building2, LogOut, Package, User, UserRound, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { useOverlayA11y } from "@/hooks/use-overlay-a11y";
import { useAccountSummary } from "@/hooks/useAccountSummary";
import { cn } from "@/lib/utils";
import { LoginDialog } from "@/components/account/auth/LoginDialog";

const FOCUS_RING = "focus-visible:ring-2 focus-visible:ring-oboya-blue/40 focus-visible:outline-none";
const itemClass = cn(
  "flex h-11 w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm font-medium text-oboya-blue-dark hover:bg-oboya-soft-white",
  FOCUS_RING
);

/** Account icon with badge; popover on desktop, bottom sheet on mobile. */
export function AccountMenu({ desktop }: { desktop: boolean }) {
  const t = useTranslations("shop");
  const pathname = usePathname();
  const { summary, clear } = useAccountSummary();
  const [open, setOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const close = () => setOpen(false);
  const signedIn = summary.status === "signedIn";
  const badge = signedIn ? summary.actionNeeded : 0;
  const dot = signedIn && summary.incomplete && badge === 0;

  useOverlayA11y({ open: open && !desktop, onClose: close, containerRef: panelRef });
  useEffect(() => {
    if (!open || !desktop) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, desktop]);

  async function signOut() {
    try {
      await fetch("/api/account/auth/logout", { method: "POST", credentials: "same-origin" });
    } finally {
      clear();
      close();
      window.location.reload();
    }
  }

  const next = encodeURIComponent(pathname || "/shop");
  const content = signedIn ? (
    <div className="flex flex-col gap-0.5">
      <div className="px-3 pb-2">
        <p className="truncate text-sm font-semibold text-oboya-blue-dark">{summary.name || summary.email}</p>
        {summary.company ? <p className="truncate text-xs text-muted-foreground">{summary.company}</p> : null}
      </div>
      {summary.incomplete ? (
        <Link
          href={{ pathname: "/account/company", query: summary.focus ? { focus: summary.focus } : {} }}
          onClick={close}
          className={cn(itemClass, "bg-oboya-orange/10 text-oboya-orange hover:bg-oboya-orange/15")}
        >
          <UserRound className="size-4 shrink-0" aria-hidden />
          <span className="min-w-0 truncate">{t("header.account.completeProfile")}</span>
        </Link>
      ) : null}
      <Link href="/account/orders" onClick={close} className={itemClass}>
        <Package className="size-4 shrink-0" aria-hidden />
        <span className="min-w-0 truncate">{t("header.account.orders")}</span>
        {badge > 0 ? (
          <span className="ml-auto rounded-full bg-oboya-orange px-1.5 text-[10px] leading-5 font-bold text-white">{badge}</span>
        ) : null}
      </Link>
      <Link href="/account/company" onClick={close} className={itemClass}>
        <Building2 className="size-4 shrink-0" aria-hidden />
        <span className="min-w-0 truncate">{t("header.account.company")}</span>
      </Link>
      <Link href="/account/profile" onClick={close} className={itemClass}>
        <User className="size-4 shrink-0" aria-hidden />
        <span className="min-w-0 truncate">{t("header.account.profile")}</span>
      </Link>
      <button type="button" onClick={signOut} className={itemClass}>
        <LogOut className="size-4 shrink-0" aria-hidden />
        <span className="min-w-0 truncate">{t("header.account.signOut")}</span>
      </button>
    </div>
  ) : (
    <Link
      href={`/account/login?next=${next}` as "/account/login"}
      onClick={close}
      className={cn(itemClass, "justify-center bg-oboya-blue text-white hover:bg-oboya-blue-dark")}
    >
      {t("header.account.signIn")}
    </Link>
  );

  const label = t("header.account.label");
  const buttonLabel = badge > 0 ? t("header.account.labelWithCount", { count: badge }) : label;
  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        aria-label={buttonLabel}
        aria-haspopup="dialog"
        aria-expanded={signedIn ? open : loginOpen}
        onClick={() => (signedIn ? setOpen((v) => !v) : setLoginOpen(true))}
        className={cn(
          "relative inline-flex size-11 shrink-0 items-center justify-center rounded-full text-oboya-blue-dark hover:bg-oboya-soft-white",
          FOCUS_RING
        )}
      >
        <User className="size-5" aria-hidden />
        {badge > 0 ? (
          <span
            aria-hidden
            className="absolute -top-0.5 -right-0.5 flex min-w-5 items-center justify-center rounded-full bg-oboya-orange px-1 text-[10px] leading-5 font-bold text-white"
          >
            {badge > 99 ? "99+" : badge}
          </span>
        ) : null}
        {dot ? <span aria-hidden className="absolute top-2 right-2 size-2.5 rounded-full border-2 border-white bg-oboya-orange" /> : null}
      </button>
      {!signedIn ? <LoginDialog open={loginOpen} onClose={() => setLoginOpen(false)} next={pathname || "/shop"} /> : null}
      {open && desktop ? (
        <div
          role="dialog"
          aria-label={label}
          className="absolute top-full right-0 z-40 mt-2 w-64 rounded-xl border border-border bg-white p-2 shadow-xl"
        >
          {content}
        </div>
      ) : null}
      {open && !desktop
        ? createPortal(
            <div className="fixed inset-0 z-[110] flex items-end">
              <button type="button" tabIndex={-1} aria-hidden onClick={close} className="absolute inset-0 bg-oboya-blue-dark/50" />
              <div
                ref={panelRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                className="relative max-h-[85dvh] w-full overflow-y-auto overscroll-contain rounded-t-2xl bg-white p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-xl"
              >
                <div className="mb-3 flex items-center justify-between">
                  <h2 id={titleId} className="text-base font-semibold text-oboya-blue-dark">
                    {label}
                  </h2>
                  <button
                    type="button"
                    onClick={close}
                    aria-label={t("header.close")}
                    className={cn("flex size-11 items-center justify-center rounded-full text-oboya-blue-dark", FOCUS_RING)}
                  >
                    <X className="size-5" aria-hidden />
                  </button>
                </div>
                {content}
              </div>
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
