-- Customer accounts, part 6/6: transactional e-mail queue + account deletion RPC.
--
-- The SMTP provider (Simply) caps volume (~300 mails / 2 h per mailbox, auto-suspension), so routes
-- never send inline: they enqueue here and the cron worker drains within EMAIL_HOURLY_BUDGET /
-- EMAIL_BURST_MAX. Only template + params are stored (no rendered body); last_error holds a short
-- code, never message content. RLS is enabled and forced with NO policies and no grants for
-- anon/authenticated: service role only.
-- customer_delete_account lives here because it needs the orders tables (part 2) and the outbox.
-- Idempotent: safe to run more than once.

begin;
set local lock_timeout = '5s';

create table if not exists public.customer_email_outbox (
  id uuid primary key default gen_random_uuid(),
  to_email text not null check (char_length(to_email) <= 254),
  to_user_id uuid,
  template text not null check (char_length(template) <= 80),
  locale text not null default 'en' check (locale in ('en', 'pt-BR', 'es', 'zh-CN')),
  params jsonb not null default '{}'::jsonb,
  priority smallint not null default 3 check (priority between 1 and 5),
  dedupe_key text,
  status text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed', 'cancelled')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  claimed_at timestamptz,
  last_error text check (last_error is null or char_length(last_error) <= 200),
  provider text,
  provider_message_id text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists customer_email_outbox_dedupe_uidx
  on public.customer_email_outbox (dedupe_key) where dedupe_key is not null;
create index if not exists customer_email_outbox_drain_idx
  on public.customer_email_outbox (status, priority, next_attempt_at);
create index if not exists customer_email_outbox_user_idx
  on public.customer_email_outbox (to_user_id) where to_user_id is not null;
create index if not exists customer_email_outbox_sent_idx
  on public.customer_email_outbox (sent_at) where status = 'sent';

drop trigger if exists trg_customer_email_outbox_touch on public.customer_email_outbox;
create trigger trg_customer_email_outbox_touch before update on public.customer_email_outbox
  for each row execute function public.customer_touch_updated_at();

alter table public.customer_email_outbox enable row level security;
alter table public.customer_email_outbox force row level security;
revoke all on public.customer_email_outbox from anon, authenticated;

-- Worker: claims up to p_limit due items by priority (1 = highest), skipping rows other workers
-- hold. Items stuck in 'sending' for 10 minutes (crashed worker) are reclaimed. attempts counts
-- claims, so a crash loop still ends at the worker's max-attempts cutoff.
create or replace function public.email_outbox_claim_batch(p_limit integer default 20)
returns setof public.customer_email_outbox
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
  with picked as (
    select id from public.customer_email_outbox
    where (status = 'queued' and next_attempt_at <= now())
       or (status = 'sending' and claimed_at < now() - interval '10 minutes')
    order by priority, next_attempt_at, created_at
    limit least(greatest(coalesce(p_limit, 0), 0), 100)
    for update skip locked
  )
  update public.customer_email_outbox o
     set status = 'sending', claimed_at = now(), attempts = o.attempts + 1
    from picked
   where o.id = picked.id
  returning o.*;
end;
$$;

revoke all on function public.email_outbox_claim_batch(integer) from public, anon, authenticated;
grant execute on function public.email_outbox_claim_batch(integer) to service_role;

-- Account deletion (LGPD/GDPR). Anonymizes the profile, drops memberships and history links,
-- cancels queued e-mails; orders, quote versions and acceptances are kept (5 years) with
-- created_by set to null once the auth user is deleted by the API afterwards.
-- Blocks (last_owner_with_members) when the caller is the last owner of a company that still has
-- other active members. A sole-member company with orders is anonymized (orders must stay);
-- one without orders is deleted.
create or replace function public.customer_delete_account()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  r record;
begin
  if v_uid is null or coalesce(auth.role(), '') <> 'authenticated' or not public.is_customer() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  -- Mark the profile deleted first: the last-owner trigger lets a deleted owner go.
  update public.customer_profiles
     set status = 'deleted', full_name = null, phone_e164 = null, job_title = null,
         notify_order_updates = false, notify_messages = false,
         marketing_opt_in = false, deleted_at = now()
   where id = v_uid;

  for r in
    select m.company_id
    from public.company_members m
    where m.user_id = v_uid and m.role = 'owner' and m.status = 'active'
      and not exists (
        select 1 from public.company_members o
        where o.company_id = m.company_id and o.user_id <> v_uid and o.role = 'owner' and o.status = 'active'
      )
  loop
    if exists (
      select 1 from public.company_members o
      where o.company_id = r.company_id and o.user_id <> v_uid and o.status = 'active'
    ) then
      raise exception 'last_owner_with_members' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.customer_orders where company_id = r.company_id) then
      update public.customer_companies
         set legal_name = 'Deleted account', trade_name = null, tax_id = null, tax_id_type = null,
             tax_id_label = null, registration = '{}'::jsonb, website = null, phone_e164 = null,
             status = 'blocked'
       where id = r.company_id;
      delete from public.customer_addresses where company_id = r.company_id;
      delete from public.company_invites where company_id = r.company_id;
    else
      delete from public.customer_companies where id = r.company_id;
    end if;
  end loop;

  delete from public.company_members where user_id = v_uid;
  delete from public.customer_submission_links where user_id = v_uid;
  update public.customer_email_outbox set status = 'cancelled', last_error = 'account_deleted'
   where to_user_id = v_uid and status = 'queued';
end;
$$;

revoke all on function public.customer_delete_account() from public, anon;
grant execute on function public.customer_delete_account() to authenticated;

commit;
