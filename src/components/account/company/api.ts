export type ApiResult<T = Record<string, unknown>> = { ok: boolean; status: number; data: T & { error?: string; fields?: string[] } };

/** JSON request to /api/account/**; never throws (network errors become status 0). */
export async function accountRequest<T = Record<string, unknown>>(method: string, url: string, body?: unknown): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as ApiResult<T>["data"];
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: {} as ApiResult<T>["data"] };
  }
}

export const FIELD_CLASS = "h-11 rounded-lg bg-white px-3 text-base";
export const SELECT_CLASS =
  "h-11 w-full rounded-lg border border-input bg-white px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60";
export const CARD_CLASS = "rounded-2xl border border-border/60 bg-white p-4 shadow-[var(--shadow-card)] sm:p-6";
export const PRIMARY_BTN = "h-11 rounded-full bg-oboya-blue px-6 text-white hover:bg-oboya-blue-dark";
export const SECONDARY_BTN = "h-11 rounded-full px-5";

/** Scrolls to and focuses a field by id (respects reduced motion). */
export function focusField(id: string) {
  const el = document.getElementById(id);
  if (!el) return false;
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
  (el as HTMLElement).focus({ preventScroll: true });
  return true;
}
