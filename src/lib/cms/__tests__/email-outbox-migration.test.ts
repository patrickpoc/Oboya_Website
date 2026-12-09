import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (name: string) =>
  readFileSync(path.resolve(__dirname, "../../../../supabase/migrations", name), "utf8");

const sql = read("2026120906_customer_email_outbox.sql");
const orders = read("2026120902_customer_orders.sql");
const storage = read("2026120904_customer_storage.sql");

/** STATIC text checks only; behaviour lives in supabase/tests/customer_rls.sql. */
describe("customer e-mail outbox migration (static text checks)", () => {
  it("creates the queue with dedupe, status and priority constraints", () => {
    expect(sql).toMatch(/create table if not exists public\.customer_email_outbox/);
    expect(sql).toMatch(/status in \('queued', 'sending', 'sent', 'failed', 'cancelled'\)/);
    expect(sql).toMatch(/priority smallint not null default 3 check \(priority between 1 and 5\)/);
    expect(sql).toMatch(/create unique index if not exists customer_email_outbox_dedupe_uidx/);
    expect(sql).toMatch(/\(status, priority, next_attempt_at\)/);
  });

  it("is service-role only: RLS forced, no policies, no client grants", () => {
    expect(sql).toMatch(/alter table public\.customer_email_outbox enable row level security/);
    expect(sql).toMatch(/alter table public\.customer_email_outbox force row level security/);
    expect(sql).toMatch(/revoke all on public\.customer_email_outbox from anon, authenticated/);
    expect(sql).not.toMatch(/create policy[^;]*customer_email_outbox/);
    expect(sql).not.toMatch(/grant [^;]*on public\.customer_email_outbox/);
  });

  it("claims batches with skip locked, priority order and a service role check", () => {
    expect(sql).toMatch(/for update skip locked/);
    expect(sql).toMatch(/order by priority, next_attempt_at/);
    expect(sql).toMatch(/revoke all on function public\.email_outbox_claim_batch\(integer\) from public, anon, authenticated/);
    expect(sql).toMatch(/grant execute on function public\.email_outbox_claim_batch\(integer\) to service_role/);
    expect(sql).toMatch(/coalesce\(auth\.role\(\), ''\) <> 'service_role'/);
  });

  it("cancels queued mail on account deletion", () => {
    expect(sql).toMatch(/set status = 'cancelled'[\s\S]*to_user_id = v_uid and status = 'queued'/);
  });

  it("pins search_path on every security definer function", () => {
    const definers = sql.match(/security definer/g)?.length ?? 0;
    const pinned = sql.match(/security definer\s+set search_path = public/g)?.length ?? 0;
    expect(pinned).toBe(definers);
  });
});

describe("customer orders / storage migrations (static text checks)", () => {
  it("tracks the outbound CRM status sync on every transition", () => {
    for (const col of [
      "crm_status_sync_status",
      "crm_status_sync_attempts",
      "crm_status_sync_last_error",
      "crm_status_synced_at",
    ]) {
      expect(orders).toContain(col);
    }
    expect(orders).toMatch(/crm_status_sync_status = 'pending'/);
  });

  it("keeps order writes behind RPCs (no write policies, definer RPCs pinned)", () => {
    expect(orders).toMatch(/force row level security/);
    expect(orders).not.toMatch(/create policy "[^"]*" on public\.customer_orders\s+for (insert|update|delete)/);
    const definers = orders.match(/security definer/g)?.length ?? 0;
    const pinned = orders.match(/security definer\s+set search_path = public/g)?.length ?? 0;
    expect(pinned).toBe(definers);
    expect(orders).toMatch(/revoke all on function public\.customer_create_order\(jsonb\) from public, anon, authenticated/);
  });

  it("uses a private bucket with read-only member policy", () => {
    expect(storage).toMatch(/'customer-documents', 'customer-documents', false/);
    expect(storage).toMatch(/for select/);
    expect(storage).not.toMatch(/for (insert|update|delete)/);
  });
});
