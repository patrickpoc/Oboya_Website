-- Integration outbox (CRM now, ERPs later) and ERP link table. Service role only.
-- Run BEFORE 2026121702_payments_core.sql (payment_apply_event writes to integration_outbox).
-- Idempotent: safe to run more than once. No DO blocks (Supabase SQL editor friendly).

begin;
set local lock_timeout = '5s';

create table if not exists public.integration_outbox (
  id uuid primary key default gen_random_uuid(),
  target text not null check (target in ('crm', 'quickbooks', 'kingdee')),
  event text not null check (event in ('order.created', 'order.paid', 'order.refunded', 'order.status_changed')),
  version integer not null default 2,
  aggregate text not null default 'order',
  aggregate_id uuid not null,
  idempotency_key text not null unique,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'dead')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists integration_outbox_due_idx
  on public.integration_outbox (status, next_attempt_at);
create index if not exists integration_outbox_aggregate_idx
  on public.integration_outbox (aggregate_id, created_at desc);

create table if not exists public.erp_links (
  id uuid primary key default gen_random_uuid(),
  target text not null check (target in ('quickbooks', 'kingdee')),
  entity text not null,
  local_id uuid not null,
  remote_id text not null,
  remote_version text,
  synced_at timestamptz not null default now(),
  unique (target, entity, local_id)
);

create or replace function public.integration_client_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('anon', 'authenticated') then
    raise exception 'Integration tables are service-role only' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_integration_outbox_client_guard on public.integration_outbox;
create trigger trg_integration_outbox_client_guard before insert or update or delete on public.integration_outbox
  for each row execute function public.integration_client_guard();
drop trigger if exists trg_erp_links_client_guard on public.erp_links;
create trigger trg_erp_links_client_guard before insert or update or delete on public.erp_links
  for each row execute function public.integration_client_guard();

alter table public.integration_outbox enable row level security;
alter table public.integration_outbox force row level security;
revoke all on public.integration_outbox from anon, authenticated;
alter table public.erp_links enable row level security;
alter table public.erp_links force row level security;
revoke all on public.erp_links from anon, authenticated;

commit;
