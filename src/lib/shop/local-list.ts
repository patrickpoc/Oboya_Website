"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Small ordered list of product ids kept in localStorage (recently viewed,
 * favorites, compare). Every storage access is wrapped in try/catch so a
 * private window, blocked storage or a full quota never breaks the page.
 * The shape `{ v: 1, ids: [] }` leaves room for a future account sync.
 */
export interface LocalListOptions {
  key: string;
  max: number;
}

interface Persisted {
  v: 1;
  ids: string[];
}

const EMPTY: readonly string[] = Object.freeze([]);
const listeners = new Map<string, Set<() => void>>();
/** Last parsed snapshot per key, so useSyncExternalStore gets a stable reference. */
const snapshots = new Map<string, { raw: string | null; ids: readonly string[] }>();

function sanitize(ids: unknown, max: number): string[] {
  if (!Array.isArray(ids)) return [];
  const out: string[] = [];
  for (const id of ids) {
    if (typeof id !== "string") continue;
    const trimmed = id.trim();
    if (!trimmed || out.includes(trimmed)) continue;
    out.push(trimmed);
    if (out.length >= max) break;
  }
  return out;
}

function readRaw(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function parseLocalList(raw: string | null, max: number): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as Partial<Persisted> | string[];
    return sanitize(Array.isArray(parsed) ? parsed : parsed?.ids, max);
  } catch {
    return [];
  }
}

export function readLocalList({ key, max }: LocalListOptions): readonly string[] {
  const raw = readRaw(key);
  const cached = snapshots.get(key);
  if (cached && cached.raw === raw) return cached.ids;
  const ids = raw === null ? EMPTY : Object.freeze(parseLocalList(raw, max));
  snapshots.set(key, { raw, ids });
  return ids;
}

function emit(key: string) {
  listeners.get(key)?.forEach((listener) => listener());
}

export function writeLocalList({ key, max }: LocalListOptions, ids: string[]): void {
  if (typeof window === "undefined") return;
  const next = sanitize(ids, max);
  try {
    if (next.length === 0) window.localStorage.removeItem(key);
    else {
      const payload: Persisted = { v: 1, ids: next };
      window.localStorage.setItem(key, JSON.stringify(payload));
    }
  } catch {
    // Storage unavailable: keep the in-memory snapshot so the UI still reacts.
    snapshots.set(key, { raw: null, ids: Object.freeze(next) });
  }
  emit(key);
}

/** Moves `id` to the front (most recent first) and trims to `max`. */
export function pushFront(ids: readonly string[], id: string, max: number): string[] {
  const trimmed = id.trim();
  if (!trimmed) return [...ids];
  return [trimmed, ...ids.filter((item) => item !== trimmed)].slice(0, max);
}

export function toggleId(
  ids: readonly string[],
  id: string,
  max: number
): { ids: string[]; added: boolean; rejected: boolean } {
  const trimmed = id.trim();
  if (!trimmed) return { ids: [...ids], added: false, rejected: false };
  if (ids.includes(trimmed)) {
    return { ids: ids.filter((item) => item !== trimmed), added: false, rejected: false };
  }
  if (ids.length >= max) return { ids: [...ids], added: false, rejected: true };
  return { ids: [...ids, trimmed], added: true, rejected: false };
}

function subscribe(key: string, listener: () => void) {
  let set = listeners.get(key);
  if (!set) {
    set = new Set();
    listeners.set(key, set);
  }
  set.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === key) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    set?.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** Reactive view of a stored list; `[]` during SSR and before hydration. */
export function useLocalList(options: LocalListOptions) {
  const { key, max } = options;
  const ids = useSyncExternalStore(
    useCallback((listener: () => void) => subscribe(key, listener), [key]),
    () => readLocalList({ key, max }),
    () => EMPTY
  );
  const set = useCallback(
    (next: string[] | ((current: readonly string[]) => string[])) => {
      const current = readLocalList({ key, max });
      writeLocalList({ key, max }, typeof next === "function" ? next(current) : next);
    },
    [key, max]
  );
  return { ids, set } as const;
}
