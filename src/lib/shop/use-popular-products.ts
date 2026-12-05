"use client";

import { useEffect, useState } from "react";

export const POPULAR_PRODUCTS_ENDPOINT = "/api/shop/popular";

let cache: string[] | null = null;
let inflight: Promise<string[]> | null = null;

/** Parses `{ ids: string[] }` from the public popular-products route. */
export function parsePopularIds(payload: unknown): string[] {
  const ids = (payload as { ids?: unknown } | null)?.ids;
  if (!Array.isArray(ids)) return [];
  return ids.filter((id): id is string => typeof id === "string" && id.trim() !== "");
}

async function fetchPopularIds(): Promise<string[]> {
  if (cache) return cache;
  if (!inflight) {
    inflight = fetch(POPULAR_PRODUCTS_ENDPOINT)
      .then(async (res) => (res.ok ? parsePopularIds(await res.json()) : []))
      .catch(() => [])
      .then((ids) => {
        cache = ids;
        inflight = null;
        return ids;
      });
  }
  return inflight;
}

/**
 * Ids of the most-quoted products (last 90 days), ranked by the server and
 * cached per session. Empty until loaded or when the route fails.
 */
export function usePopularProductIds(): string[] {
  const [ids, setIds] = useState<string[]>(() => cache ?? []);
  useEffect(() => {
    if (cache) return;
    let cancelled = false;
    void fetchPopularIds().then((next) => {
      if (!cancelled) setIds(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return ids;
}
