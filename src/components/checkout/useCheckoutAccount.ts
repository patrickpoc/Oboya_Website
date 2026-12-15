"use client";

import { useCallback, useEffect, useState } from "react";
import { refreshAccountSummary } from "@/hooks/useAccountSummary";
import type { Completeness } from "@/lib/account/types";
import type { LoginFlags } from "@/components/account/auth/LoginFlow";

export type CheckoutAccount =
  | { status: "loading" }
  | { status: "signedOut"; flags: LoginFlags }
  | { status: "unavailable" }
  | { status: "ready"; completeness: Completeness; countryCode: string; hasCompany: boolean; needsPassword: boolean };

const NO_FLAGS: LoginFlags = { password: false, google: false, microsoft: false };

/** Session + completeness for the checkout submit step. Only fetches when `enabled` (requireAccount on). `refresh` resolves with the fresh state. */
export function useCheckoutAccount(enabled: boolean) {
  const [state, setState] = useState<CheckoutAccount>({ status: "loading" });
  const load = useCallback(async (): Promise<CheckoutAccount> => {
    try {
      const res = await fetch("/api/account/me", { cache: "no-store", credentials: "same-origin" });
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.signedIn === false) {
        return { status: "signedOut", flags: d.authFlags ?? NO_FLAGS };
      } else if (res.ok) {
        return {
          status: "ready",
          completeness: d.completeness as Completeness,
          countryCode: d.profile?.countryCode ?? "",
          hasCompany: Boolean(d.company),
          needsPassword: d.authFlags?.password === true && d.hasPassword === false,
        };
      } else if (res.status === 401 || res.status === 403) {
        return { status: "signedOut", flags: d.authFlags ?? NO_FLAGS };
      } else {
        return { status: "unavailable" };
      }
    } catch {
      return { status: "unavailable" };
    }
  }, []);
  const refresh = useCallback(async () => {
    void refreshAccountSummary();
    const next = await load();
    setState(next);
    return next;
  }, [load]);
  useEffect(() => {
    if (enabled) void load().then(setState);
  }, [enabled, load]);
  return { account: state, refresh };
}
