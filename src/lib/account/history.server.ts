import "server-only";

import { publicHistoryStatus } from "@/lib/account/order-lifecycle";
import type { HistoryDetail, HistoryEntry, HistoryItem, InboxStatus } from "@/lib/account/types";
import { createServiceClient, isServiceRoleConfigured } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type Row = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const obj = (v: unknown): Row => (v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : {});

/**
 * Safe projection of a legacy quote submission (plan S7): reference, date, public status, items,
 * currency/total. Never `meta`, internal notes, assignee or anything about another data subject.
 * Submissions created by customer_create_order carry `customerOrderId` and are shown as orders instead.
 */
export function projectHistoryEntry(row: Row): HistoryEntry | null {
  const data = obj(row.data);
  if (str(data.customerOrderId)) return null;
  const status = publicHistoryStatus((row.status as InboxStatus | "spam") ?? "new");
  if (!status) return null;
  const items = Array.isArray(data.items) ? data.items : [];
  return {
    id: row.id as string,
    reference: str(data.referenceId),
    createdAt: row.created_at as string,
    status,
    itemCount: num(data.itemCount) ?? items.length,
    currency: str(data.currency),
    total: num(data.total),
  };
}

export function projectHistoryItems(row: Row): HistoryItem[] {
  const data = obj(row.data);
  const items = Array.isArray(data.items) ? (data.items as unknown[]) : [];
  return items.map((raw) => {
    const i = obj(raw);
    return {
      productId: str(i.productId),
      variantId: str(i.variantId),
      sku: str(i.sku),
      name: str(i.name) ?? str(i.sku) ?? "",
      quantity: num(i.quantity) ?? 0,
      image: str(i.image),
    };
  });
}

export function projectHistoryDetail(row: Row): HistoryDetail | null {
  const entry = projectHistoryEntry(row);
  if (!entry) return null;
  const data = obj(row.data);
  return { ...entry, message: str(data.message), items: projectHistoryItems(row) };
}

/** Submission ids linked to the caller (RLS: own rows only). */
async function linkedSubmissionIds(): Promise<string[]> {
  const db = await createClient();
  const { data } = await db.from("customer_submission_links").select("submission_id").limit(500);
  return (data ?? []).map((r) => r.submission_id as string);
}

const SUB_COLS = "id,status,created_at,data";

export async function listHistory(): Promise<HistoryEntry[]> {
  if (!isServiceRoleConfigured()) return [];
  const ids = await linkedSubmissionIds();
  if (!ids.length) return [];
  const { data } = await createServiceClient().from("cms_form_submissions").select(SUB_COLS)
    .in("id", ids).eq("type", "quote").neq("status", "spam").order("created_at", { ascending: false }).limit(200);
  return ((data ?? []) as Row[]).map(projectHistoryEntry).filter((e): e is HistoryEntry => Boolean(e));
}

/** Detail of one linked submission; null when it is not linked to the caller (404, never 403). */
export async function loadHistoryDetail(submissionId: string): Promise<HistoryDetail | null> {
  if (!isServiceRoleConfigured()) return null;
  const ids = await linkedSubmissionIds();
  if (!ids.includes(submissionId)) return null;
  const { data } = await createServiceClient().from("cms_form_submissions").select(SUB_COLS)
    .eq("id", submissionId).eq("type", "quote").neq("status", "spam").maybeSingle();
  return data ? projectHistoryDetail(data as Row) : null;
}

/** Re-runs the e-mail match (service role RPC). Returns how many new links were created. */
export async function relinkHistory(userId: string): Promise<number> {
  if (!isServiceRoleConfigured()) return 0;
  const { data } = await createServiceClient().rpc("customer_link_history", { p_user_id: userId });
  return typeof data === "number" ? data : 0;
}
