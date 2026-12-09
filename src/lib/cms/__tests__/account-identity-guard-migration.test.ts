import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (name: string) =>
  readFileSync(path.resolve(__dirname, "../../../../supabase/migrations", name), "utf8");

const sql = read("2026120903_account_identity_guard.sql");
const core = read("2026120901_customer_accounts_core.sql");

/** STATIC text checks only (they do not execute SQL); behaviour lives in supabase/tests/customer_rls.sql. */
describe("account identity guard migration (static text checks)", () => {
  it("drops the CMS profile self-insert policy and never recreates it", () => {
    expect(sql).toMatch(/drop policy if exists "Users insert own profile" on public\.cms_user_profiles/);
    expect(sql).not.toMatch(/create policy "Users insert own profile"/);
  });

  it("guards both directions with BEFORE INSERT triggers and a SECURITY DEFINER function", () => {
    expect(sql).toMatch(/before insert\s+on public\.cms_user_profiles/);
    expect(sql).toMatch(/before insert\s+on public\.customer_profiles/);
    expect(sql).toMatch(/function public\.account_identity_guard\(\)[\s\S]*?security definer\s+set search_path = public/);
    expect(sql).toContain("account_type_conflict");
    expect(sql).toMatch(/from public\.customer_profiles where id = new\.id/);
    expect(sql).toMatch(/from public\.cms_user_profiles where id = new\.id/);
  });

  it("does not bypass the service role in the guard", () => {
    const guard = sql.slice(sql.indexOf("function public.account_identity_guard"), sql.indexOf("drop trigger"));
    expect(guard).not.toMatch(/service_role/);
  });

  it("exposes account_identity_for_email to the service role only", () => {
    expect(sql).toMatch(/revoke all on function public\.account_identity_for_email\(text\) from public, anon, authenticated/);
    expect(sql).toMatch(/grant execute on function public\.account_identity_for_email\(text\) to service_role/);
    expect(sql).toMatch(/'customer'/);
    expect(sql).toMatch(/'staff'/);
    expect(sql).toMatch(/'none'/);
  });

  it("is re-runnable and transactional", () => {
    expect(sql).toMatch(/^begin;/m);
    expect(sql).toMatch(/set local lock_timeout/);
    expect(sql.trimEnd()).toMatch(/commit;$/);
    expect(sql).toMatch(/drop trigger if exists trg_account_identity_guard/);
  });
});

describe("customer core migration (static text checks)", () => {
  it("enables and forces RLS on every customer table", () => {
    for (const t of [
      "customer_profiles",
      "customer_companies",
      "company_members",
      "company_invites",
      "customer_addresses",
      "customer_consents",
      "customer_audit_log",
      "customer_submission_links",
    ]) {
      expect(core).toContain(`'${t}'`);
    }
    expect(core).toMatch(/enable row level security/);
    expect(core).toMatch(/force row level security/);
    expect(core.toLowerCase()).not.toContain("disable row level security");
  });

  it("keeps definer functions pinned to search_path", () => {
    const definers = core.match(/security definer/g)?.length ?? 0;
    const pinned = core.match(/security definer\s+set search_path = public/g)?.length ?? 0;
    expect(definers).toBeGreaterThan(0);
    expect(pinned).toBe(definers);
  });

  it("never exposes token_hash to clients", () => {
    expect(core).toMatch(/grant select \(id, company_id, email, role, expires_at[^)]*\)\s+on public\.company_invites/);
    expect(core).not.toMatch(/grant select on public\.company_invites/);
  });
});
