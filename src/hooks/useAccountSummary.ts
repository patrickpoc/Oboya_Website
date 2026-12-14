"use client";

import { completenessFocus } from "@/lib/account/countries/completeness";
import { useCallback, useEffect, useSyncExternalStore } from "react";

export type AccountSummary =
  | { status: "loading" }
  | { status: "signedOut" }
  | {
      status: "signedIn";
      name: string | null;
      email: string | null;
      company: string | null;
      incomplete: boolean;
      /** `?focus=` value for the first missing field. */
      focus?: string;
      actionNeeded: number;
    };

const TTL_MS = 60_000;
const LOADING: AccountSummary = { status: "loading" };
let state: AccountSummary = LOADING;
let fetchedAt = 0;
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function set(next: AccountSummary) {
  state = next;
  fetchedAt = Date.now();
  listeners.forEach((l) => l());
}

async function load(force = false) {
  if (!force && state.status !== "loading" && Date.now() - fetchedAt < TTL_MS) return;
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const res = await fetch("/api/account/me", { cache: "no-store", credentials: "same-origin" });
      if (res.status === 401 || res.status === 403 || res.status === 503) return set({ status: "signedOut" });
      if (!res.ok) return set(state.status === "loading" ? { status: "signedOut" } : state);
      const d = await res.json();
      if (d?.signedIn === false) return set({ status: "signedOut" });
      set({
        status: "signedIn",
        name: d.profile?.fullName ?? null,
        email: d.email ?? null,
        company: d.company?.tradeName || d.company?.legalName || null,
        incomplete: d.completeness ? !d.completeness.complete : false,
        focus: completenessFocus(d.completeness?.missing ?? []),
        actionNeeded: Number(d.actionNeeded) > 0 ? Number(d.actionNeeded) : 0,
      });
    } catch {
      if (state.status === "loading") set({ status: "signedOut" });
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** Force a re-fetch (after sign-in, profile or company changes). */
export const refreshAccountSummary = () => load(true);

/** Client-side account summary from /api/account/me, shared in memory. Server and first client render are "loading". */
export function useAccountSummary() {
  const summary = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => void listeners.delete(cb);
    },
    () => state,
    () => LOADING
  );
  useEffect(() => {
    void load();
  }, []);
  const refresh = useCallback(() => refreshAccountSummary(), []);
  const clear = useCallback(() => set({ status: "signedOut" }), []);
  return { summary, refresh, clear };
}
