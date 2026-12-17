-- Payments, part 1/2: gateway accounts, SKU routes, attempts, refunds, webhook events, order columns.
-- Run order: 2026121701_integration_outbox.sql, this file, then 2026121703_payments_rpcs.sql.
-- Writes are service role only (client guard triggers + RLS without write policies).
-- Secrets never live here: secret_ref is an env prefix (MP_BR_RECYCLING -> MP_BR_RECYCLING_ACCESS_TOKEN).
-- Idempotent. No DO blocks (Supabase SQL editor friendly).

begin;
set local lock_timeout = '5s';

create table if not exists public.payment_gateway_accounts (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,40}$'),
  gateway text not null check (gateway in ('mercadopago', 'stripe')),
  country_code char(2) not null check (country_code ~ '^[A-Z]{2}$'),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  legal_entity_name text not null default '',
  tax_id text not null default '',
  is_default boolean not null default false,
  is_mixed_cart_account boolean not null default false,
  enabled boolean not null default false,
  environment text not null default 'test' check (environment in ('test', 'live')),
  secret_ref text not null check (secret_ref ~ '^[A-Z0-9_]{3,60}$'),
  statement_descriptor text not null default '' check (char_length(statement_descriptor) <= 13),
  settings jsonb not null default '{}'::jsonb,
  supported_methods jsonb not null default '[]'::jsonb,
  last_webhook_at timestamptz,
  last_invalid_webhook_at timestamptz,
  last_health_at timestamptz,
  last_health_ok boolean,
  last_health_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists payment_gateway_accounts_default_uidx
  on public.payment_gateway_accounts (gateway, country_code) where is_default;
create unique index if not exists payment_gateway_accounts_mixed_uidx
  on public.payment_gateway_accounts (gateway, country_code) where is_mixed_cart_account;

create table if not exists public.payment_sku_routes (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.payment_gateway_accounts(id) on delete cascade,
  match_type text not null check (match_type in ('sku', 'product', 'variant')),
  match_value text not null check (char_length(match_value) between 1 and 120),
  priority integer not null default 0,
  notes text check (notes is null or char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  unique (match_type, match_value)
);
create index if not exists payment_sku_routes_account_idx on public.payment_sku_routes (account_id);

create table if not exists public.payment_attempts (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.customer_orders(id) on delete restrict,
  account_id uuid not null references public.payment_gateway_accounts(id) on delete restrict,
  gateway text not null check (gateway in ('mercadopago', 'stripe')),
  environment text not null check (environment in ('test', 'live')),
  attempt_no integer not null default 1,
  status text not null default 'created' check (status in (
    'created', 'redirected', 'pending', 'approved', 'rejected', 'expired', 'cancelled',
    'refunded', 'partially_refunded', 'charged_back', 'in_mediation'
  )),
  idempotency_key text not null unique,
  client_key text,
  provider_preference_id text,
  provider_session_id text,
  provider_payment_id text,
  provider_status text,
  provider_status_detail text,
  payment_method_id text,
  payment_type text,
  installments integer,
  amount numeric(14, 2) not null check (amount > 0),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  fee_amount numeric(14, 2),
  net_amount numeric(14, 2),
  refunded_amount numeric(14, 2) not null default 0,
  payer jsonb not null default '{}'::jsonb,
  lines_snapshot jsonb not null default '[]'::jsonb,
  allocation jsonb,
  mixed_cart boolean not null default false,
  stock_state text not null default 'none' check (stock_state in ('none', 'reserved', 'committed', 'released', 'returned')),
  redirect_url text,
  expires_at timestamptz,
  approved_at timestamptz,
  raw jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (order_id, attempt_no)
);
create unique index if not exists payment_attempts_provider_payment_uidx
  on public.payment_attempts (gateway, provider_payment_id) where provider_payment_id is not null;
alter table public.payment_gateway_accounts add column if not exists last_invalid_webhook_at timestamptz;
alter table public.payment_attempts add column if not exists client_key text;
create index if not exists payment_attempts_client_key_idx on public.payment_attempts (client_key, created_at desc) where client_key is not null;
create index if not exists payment_attempts_order_idx on public.payment_attempts (order_id, attempt_no desc);
create index if not exists payment_attempts_open_idx
  on public.payment_attempts (expires_at) where status in ('created', 'redirected', 'pending', 'rejected');

create table if not exists public.payment_refunds (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.payment_attempts(id) on delete restrict,
  provider_refund_id text unique,
  amount numeric(14, 2) not null check (amount > 0),
  status text not null default 'pending',
  reason text check (reason is null or char_length(reason) <= 500),
  actor_id text,
  actor_label text,
  raw jsonb,
  created_at timestamptz not null default now()
);
create index if not exists payment_refunds_attempt_idx on public.payment_refunds (attempt_id);

create table if not exists public.payment_webhook_events (
  id uuid primary key default gen_random_uuid(),
  gateway text not null check (gateway in ('mercadopago', 'stripe')),
  account_id uuid references public.payment_gateway_accounts(id) on delete set null,
  external_id text not null check (char_length(external_id) between 1 and 200),
  event_type text,
  payload jsonb,
  signature_ok boolean not null default false,
  processed_at timestamptz,
  error text,
  received_at timestamptz not null default now(),
  unique (gateway, external_id)
);
create index if not exists payment_webhook_events_received_idx on public.payment_webhook_events (received_at desc);

-- Order columns -------------------------------------------------------------
-- Normalise anything the new check would reject (null or legacy values) before adding it.
update public.customer_orders set payment_status = 'none'
 where payment_status is null or payment_status not in (
  'none', 'pending', 'paid', 'failed', 'expired', 'cancelled', 'refunded', 'partially_refunded', 'charged_back', 'in_mediation'
 );
alter table public.customer_orders alter column payment_status set default 'none';
alter table public.customer_orders alter column payment_status set not null;
alter table public.customer_orders drop constraint if exists customer_orders_payment_status_check;
alter table public.customer_orders add constraint customer_orders_payment_status_check check (payment_status in (
  'none', 'pending', 'paid', 'failed', 'expired', 'cancelled', 'refunded', 'partially_refunded', 'charged_back', 'in_mediation'
));
alter table public.customer_orders drop constraint if exists customer_orders_status_check;
alter table public.customer_orders add constraint customer_orders_status_check check (status in (
  'submitted', 'under_review', 'quoted', 'revision_requested', 'accepted', 'declined',
  'expired', 'cancelled', 'in_production', 'shipped', 'delivered', 'closed',
  'awaiting_payment', 'paid'
));
alter table public.customer_orders add column if not exists payment_attempt_id uuid references public.payment_attempts(id) on delete set null;
alter table public.customer_orders add column if not exists payment_gateway text;
alter table public.customer_orders add column if not exists total_amount numeric(14, 2);
-- Fees, net and the payee account stay on payment_attempts only: customers hold a table-wide SELECT on customer_orders.
alter table public.customer_orders add column if not exists refunded_amount numeric(14, 2) not null default 0;
alter table public.customer_orders add column if not exists paid_at timestamptz;
create index if not exists customer_orders_kind_payment_idx
  on public.customer_orders (kind, payment_status, created_at desc);

-- Guards, touch triggers ----------------------------------------------------
create or replace function public.payment_client_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('anon', 'authenticated') then
    raise exception 'Payment tables are service-role only' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_payment_gateway_accounts_guard on public.payment_gateway_accounts;
create trigger trg_payment_gateway_accounts_guard before insert or update or delete on public.payment_gateway_accounts
  for each row execute function public.payment_client_guard();
drop trigger if exists trg_payment_sku_routes_guard on public.payment_sku_routes;
create trigger trg_payment_sku_routes_guard before insert or update or delete on public.payment_sku_routes
  for each row execute function public.payment_client_guard();
drop trigger if exists trg_payment_attempts_guard on public.payment_attempts;
create trigger trg_payment_attempts_guard before insert or update or delete on public.payment_attempts
  for each row execute function public.payment_client_guard();
drop trigger if exists trg_payment_refunds_guard on public.payment_refunds;
create trigger trg_payment_refunds_guard before insert or update or delete on public.payment_refunds
  for each row execute function public.payment_client_guard();
drop trigger if exists trg_payment_webhook_events_guard on public.payment_webhook_events;
create trigger trg_payment_webhook_events_guard before insert or update or delete on public.payment_webhook_events
  for each row execute function public.payment_client_guard();

drop trigger if exists trg_payment_gateway_accounts_touch on public.payment_gateway_accounts;
create trigger trg_payment_gateway_accounts_touch before update on public.payment_gateway_accounts
  for each row execute function public.customer_touch_updated_at();
drop trigger if exists trg_payment_attempts_touch on public.payment_attempts;
create trigger trg_payment_attempts_touch before update on public.payment_attempts
  for each row execute function public.customer_touch_updated_at();

-- RLS -----------------------------------------------------------------------
alter table public.payment_gateway_accounts enable row level security;
alter table public.payment_gateway_accounts force row level security;
revoke all on public.payment_gateway_accounts from anon, authenticated;
alter table public.payment_sku_routes enable row level security;
alter table public.payment_sku_routes force row level security;
revoke all on public.payment_sku_routes from anon, authenticated;
alter table public.payment_refunds enable row level security;
alter table public.payment_refunds force row level security;
revoke all on public.payment_refunds from anon, authenticated;
alter table public.payment_webhook_events enable row level security;
alter table public.payment_webhook_events force row level security;
revoke all on public.payment_webhook_events from anon, authenticated;

alter table public.payment_attempts enable row level security;
alter table public.payment_attempts force row level security;
revoke all on public.payment_attempts from anon, authenticated;
-- Company members read a safe column subset (no payer, raw, provider ids, fees).
grant select (id, order_id, attempt_no, status, amount, currency, payment_method_id, payment_type, installments,
              redirect_url, expires_at, approved_at, created_at)
  on public.payment_attempts to authenticated;
drop policy if exists "Members read payment attempts" on public.payment_attempts;
create policy "Members read payment attempts" on public.payment_attempts
  for select to authenticated
  using (exists (select 1 from public.customer_orders o where o.id = payment_attempts.order_id));

-- Seeds (accounts only; no credentials, all disabled except Recycling BR which still needs its env vars) -----
insert into public.payment_gateway_accounts
  (slug, gateway, country_code, currency, legal_entity_name, is_default, is_mixed_cart_account, enabled, secret_ref, statement_descriptor, settings)
values
  ('mp-br-recycling', 'mercadopago', 'BR', 'BRL', 'Oboya Recycling', true, true, true, 'MP_BR_RECYCLING', 'OBOYA',
   '{"installments_max":12,"excluded_payment_types":[],"preference_expiration_minutes":60,"boleto_expiration_days":3,"pix_expiration_minutes":30}'),
  ('mp-br-ecovaso', 'mercadopago', 'BR', 'BRL', 'Oboya QS Ecovaso', false, false, false, 'MP_BR_ECOVASO', 'OBOYA ECOVASO',
   '{"installments_max":12,"excluded_payment_types":[],"preference_expiration_minutes":60,"boleto_expiration_days":3,"pix_expiration_minutes":30}'),
  ('mp-ar', 'mercadopago', 'AR', 'ARS', '', true, true, false, 'MP_AR', '', '{"installments_max":12}'),
  ('mp-cl', 'mercadopago', 'CL', 'CLP', '', true, true, false, 'MP_CL', '', '{"installments_max":12}'),
  ('mp-co', 'mercadopago', 'CO', 'COP', '', true, true, false, 'MP_CO', '', '{"installments_max":12}'),
  ('mp-mx', 'mercadopago', 'MX', 'MXN', '', true, true, false, 'MP_MX', '', '{"installments_max":12}'),
  ('mp-pe', 'mercadopago', 'PE', 'PEN', '', true, true, false, 'MP_PE', '', '{"installments_max":12}'),
  ('mp-uy', 'mercadopago', 'UY', 'UYU', '', true, true, false, 'MP_UY', '', '{"installments_max":12}'),
  ('stripe-us-oboya', 'stripe', 'US', 'USD', '', true, true, false, 'STRIPE_US_OBOYA', '', '{}')
on conflict (slug) do nothing;

commit;
