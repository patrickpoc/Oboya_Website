begin;
set local lock_timeout = '5s';

-- Website change log: structured "where / what" columns + super-admin-only read.
-- Additive and nullable: existing rows keep working (details/resource_id stay).

alter table public.cms_audit_logs
  add column if not exists user_email text,
  add column if not exists entity_type text,
  add column if not exists entity_label text,
  add column if not exists changes jsonb;

create index if not exists cms_audit_logs_created_at_idx
  on public.cms_audit_logs (created_at desc);
create index if not exists cms_audit_logs_module_created_at_idx
  on public.cms_audit_logs (module, created_at desc);
create index if not exists cms_audit_logs_user_created_at_idx
  on public.cms_audit_logs (user_id, created_at desc);

-- Only an active super_admin may read the log.
drop policy if exists "Authenticated read audit logs" on public.cms_audit_logs;
drop policy if exists "Staff read audit logs" on public.cms_audit_logs;
drop policy if exists "Super admin read audit logs" on public.cms_audit_logs;
create policy "Super admin read audit logs"
  on public.cms_audit_logs for select
  to authenticated
  using (public.cms_has_role(array['super_admin']));

-- No INSERT policy for client sessions: rows are written only by the server
-- with the service role (bypasses RLS), so authorship cannot be forged.
drop policy if exists "Authenticated insert audit logs" on public.cms_audit_logs;
drop policy if exists "Staff insert audit logs" on public.cms_audit_logs;
drop policy if exists "Staff insert own audit logs" on public.cms_audit_logs;

commit;
