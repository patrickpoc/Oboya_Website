-- CRM lead forwarding state, stored on the submission row (service role writes only).
-- Existing rows become 'skipped' so deploying never triggers a mass send; use the backfill script.
alter table public.cms_form_submissions
  add column if not exists crm_sync_status text not null default 'skipped',
  add column if not exists crm_sync_attempts integer not null default 0,
  add column if not exists crm_synced_at timestamptz,
  add column if not exists crm_last_error text;

alter table public.cms_form_submissions
  alter column crm_sync_status set default 'pending';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'cms_form_submissions_crm_sync_status_check'
      and conrelid = 'public.cms_form_submissions'::regclass
  ) then
    alter table public.cms_form_submissions
      add constraint cms_form_submissions_crm_sync_status_check
      check (crm_sync_status in ('pending', 'sent', 'failed', 'skipped'));
  end if;
end $$;

create index if not exists cms_form_submissions_crm_pending_idx
  on public.cms_form_submissions (created_at)
  where crm_sync_status = 'pending';
