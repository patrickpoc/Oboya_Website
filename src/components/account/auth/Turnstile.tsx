"use client";

import { useEffect, useRef, useState } from "react";

type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id?: string) => void;
  remove: (id?: string) => void;
};
declare global {
  interface Window { turnstile?: TurnstileApi }
}

const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
export const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || "";

function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  return new Promise((resolve, reject) => {
    let s = document.querySelector<HTMLScriptElement>(`script[src="${SRC}"]`);
    if (!s) {
      s = document.createElement("script");
      s.src = SRC;
      s.async = true;
      document.head.appendChild(s);
    }
    s.addEventListener("load", () => resolve(), { once: true });
    s.addEventListener("error", () => reject(new Error("turnstile")), { once: true });
  });
}

/**
 * Cloudflare Turnstile widget (script tag, no dependency). Renders nothing when the site key is absent.
 * Works with Invisible and Managed widgets: `appearance: "interaction-only"` keeps a managed widget hidden unless a
 * challenge needs the user, and the host reserves no space, so an invisible widget adds no gap to the form.
 * `errorText` is shown when the challenge fails (network, blocked script, failed verification).
 */
/** Per-widget action; the server checks it (RFQ) and it shows up in Cloudflare analytics. */
export type TurnstileAction = "send-code" | "account-signin" | "admin-signin" | "admin-forgot" | "admin-password" | "account-password" | "rfq";

export function Turnstile({
  onToken, resetKey, errorText, action,
}: { onToken: (token: string | null) => void; resetKey: number; errorText?: string; action: TurnstileAction }) {
  const host = useRef<HTMLDivElement>(null);
  const cb = useRef(onToken);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    cb.current = onToken;
  });

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY || !host.current) return;
    let id: string | undefined;
    let cancelled = false;
    const fail = () => {
      cb.current(null);
      if (!cancelled) setFailed(true);
    };
    cb.current(null);
    loadScript()
      .then(() => {
        if (cancelled || !host.current || !window.turnstile) return;
        setFailed(false);
        id = window.turnstile.render(host.current, {
          sitekey: TURNSTILE_SITE_KEY,
          appearance: "interaction-only",
          action,
          callback: (t: string) => {
            setFailed(false);
            cb.current(t);
          },
          "expired-callback": () => cb.current(null),
          "error-callback": () => {
            fail();
            return true;
          },
        });
      })
      .catch(fail);
    return () => {
      cancelled = true;
      if (id) window.turnstile?.remove(id);
    };
  }, [resetKey, action]);

  if (!TURNSTILE_SITE_KEY) return null;
  return (
    <div className="empty:hidden" data-testid="turnstile">
      <div ref={host} className="empty:hidden [&_iframe]:max-w-full" />
      {failed && errorText ? (
        <p role="alert" className="mt-1 text-sm font-medium text-oboya-orange">{errorText}</p>
      ) : null}
    </div>
  );
}
