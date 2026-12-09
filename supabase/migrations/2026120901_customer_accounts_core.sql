-- Customer accounts, part 1/6: profiles, companies, members, invites, addresses,
-- consents, audit log, submission links (read-only quote history).
--
-- Customers live in the same auth.users as staff but are separated by table:
--   * authorization = active customer_profiles row + active company_members row
--   * staff = cms_user_profiles (see 2026120903_account_identity_guard.sql: the two never overlap)
-- Every table: RLS enabled AND forced, deny by default, one policy per command, privileges
-- revoked from anon/authenticated and granted back only where a policy exists.
-- Writes that need cross-row rules go through SECURITY DEFINER RPCs (search_path = public,
-- explicit auth.uid()/role/state checks). Staff and the app's server code use the service role.
--
-- "Client" below means current_user in (anon, authenticated). SECURITY DEFINER RPCs run as the
-- function owner, so the freeze triggers (SECURITY INVOKER) let RPC writes through.
-- Idempotent: safe to run more than once.

begin;
set local lock_timeout = '5s';

create or replace function public.customer_touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table if not exists public.customer_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  country_code char(2) not null check (country_code ~ '^[A-Z]{2}$'),
  full_name text check (full_name is null or char_length(full_name) <= 200),
  phone_e164 text check (phone_e164 is null or phone_e164 ~ '^\+[1-9][0-9]{6,14}$'),
  job_title text check (job_title is null or char_length(job_title) <= 120),
  locale text not null default 'en' check (locale in ('en', 'pt-BR', 'es', 'zh-CN')),
  status text not null default 'active' check (status in ('active', 'disabled', 'deleted')),
  notify_order_updates boolean not null default true,
  notify_messages boolean not null default true,
  marketing_opt_in boolean not null default false,
  marketing_opt_in_at timestamptz,
  completeness_email_sent_at timestamptz,
  first_login_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.customer_companies (
  id uuid primary key default gen_random_uuid(),
  account_type text not null default 'company' check (account_type in ('company', 'individual')),
  legal_name text not null check (char_length(legal_name) between 1 and 200),
  trade_name text check (trade_name is null or char_length(trade_name) <= 200),
  country_code char(2) not null check (country_code ~ '^[A-Z]{2}$'),
  tax_id text check (tax_id is null or char_length(tax_id) <= 64),
  tax_id_type text check (tax_id_type is null or tax_id_type in ('cnpj', 'cpf', 'ein', 'vat', 'uscc', 'rfc', 'other')),
  tax_id_label text check (tax_id_label is null or char_length(tax_id_label) <= 40),
  registration jsonb not null default '{}'::jsonb,
  website text check (website is null or char_length(website) <= 300),
  phone_e164 text check (phone_e164 is null or phone_e164 ~ '^\+[1-9][0-9]{6,14}$'),
  default_currency text check (default_currency is null or default_currency ~ '^[A-Z]{3}$'),
  status text not null default 'active' check (status in ('active', 'blocked')),
  crm_account_id text,
  completed_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((tax_id is null) = (tax_id_type is null))
);

create unique index if not exists customer_companies_tax_id_uidx
  on public.customer_companies (country_code, tax_id_type, tax_id)
  where tax_id is not null;
create index if not exists customer_companies_legal_name_idx
  on public.customer_companies (lower(legal_name));
create index if not exists customer_companies_country_idx on public.customer_companies (country_code);
create index if not exists customer_companies_status_idx on public.customer_companies (status);

create table if not exists public.company_members (
  company_id uuid not null references public.customer_companies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'buyer', 'viewer')),
  status text not null default 'active' check (status in ('active', 'removed')),
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (company_id, user_id)
);
create index if not exists company_members_user_idx
  on public.company_members (user_id) where status = 'active';

create table if not exists public.company_invites (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.customer_companies(id) on delete cascade,
  email text not null check (email = lower(email) and char_length(email) <= 254),
  role text not null check (role in ('owner', 'admin', 'buyer', 'viewer')),
  token_hash text not null unique,
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id) on delete set null,
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists company_invites_pending_idx
  on public.company_invites (company_id, email) where accepted_at is null;

create table if not exists public.customer_addresses (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.customer_companies(id) on delete cascade,
  label text check (label is null or char_length(label) <= 80),
  kind text not null default 'both' check (kind in ('billing', 'shipping', 'both')),
  recipient_name text check (recipient_name is null or char_length(recipient_name) <= 200),
  line1 text not null check (char_length(line1) between 1 and 200),
  line2 text check (line2 is null or char_length(line2) <= 200),
  district text check (district is null or char_length(district) <= 120),
  city text not null check (char_length(city) between 1 and 120),
  state_code text check (state_code is null or char_length(state_code) <= 40),
  postal_code text check (postal_code is null or char_length(postal_code) <= 20),
  country_code char(2) not null check (country_code ~ '^[A-Z]{2}$'),
  phone_e164 text check (phone_e164 is null or phone_e164 ~ '^\+[1-9][0-9]{6,14}$'),
  is_default_billing boolean not null default false,
  is_default_shipping boolean not null default false,
  validated_rule_version text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not is_default_billing or kind in ('billing', 'both')),
  check (not is_default_shipping or kind in ('shipping', 'both'))
);
create index if not exists customer_addresses_company_idx on public.customer_addresses (company_id);

create table if not exists public.customer_consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('privacy', 'terms', 'marketing', 'quote_acceptance')),
  version text not null check (char_length(version) <= 120),
  granted boolean not null,
  ip_hash text,
  created_at timestamptz not null default now()
);
create index if not exists customer_consents_user_kind_idx
  on public.customer_consents (user_id, kind, created_at desc);

create table if not exists public.customer_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_type text not null check (actor_type in ('customer', 'staff', 'system')),
  actor_id uuid,
  actor_label text,
  company_id uuid,
  action text not null,
  target_type text,
  target_id text,
  meta jsonb not null default '{}'::jsonb,
  ip_hash text,
  created_at timestamptz not null default now()
);
create index if not exists customer_audit_log_company_idx
  on public.customer_audit_log (company_id, created_at desc);
create index if not exists customer_audit_log_actor_idx
  on public.customer_audit_log (actor_id, created_at desc);

create table if not exists public.customer_submission_links (
  user_id uuid not null references auth.users(id) on delete cascade,
  submission_id uuid not null references public.cms_form_submissions(id) on delete cascade,
  linked_at timestamptz not null default now(),
  primary key (user_id, submission_id)
);
create index if not exists customer_submission_links_submission_idx
  on public.customer_submission_links (submission_id);

-- ---------------------------------------------------------------------------
-- Helpers (SECURITY DEFINER so policies never recurse through RLS)
-- ---------------------------------------------------------------------------
create or replace function public.is_customer()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and exists (
    select 1 from public.customer_profiles
    where id = auth.uid() and status = 'active'
  );
$$;

create or replace function public.customer_company_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select m.company_id
  from public.company_members m
  join public.customer_profiles p on p.id = m.user_id and p.status = 'active'
  where m.user_id = auth.uid() and m.status = 'active';
$$;

create or replace function public.customer_has_company_role(p_company uuid, p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.company_members m
    join public.customer_profiles p on p.id = m.user_id and p.status = 'active'
    where m.company_id = p_company
      and m.user_id = auth.uid()
      and m.status = 'active'
      and m.role = any (p_roles)
  );
$$;

revoke all on function public.is_customer() from public, anon;
revoke all on function public.customer_company_ids() from public, anon;
revoke all on function public.customer_has_company_role(uuid, text[]) from public, anon;
grant execute on function public.is_customer() to authenticated, service_role;
grant execute on function public.customer_company_ids() to authenticated, service_role;
grant execute on function public.customer_has_company_role(uuid, text[]) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['customer_profiles', 'customer_companies', 'company_members', 'customer_addresses']
  loop
    execute format('drop trigger if exists trg_%1$s_touch on public.%1$s', t);
    execute format(
      'create trigger trg_%1$s_touch before update on public.%1$s for each row execute function public.customer_touch_updated_at()',
      t
    );
  end loop;
end
$$;

-- Profile: clients cannot change status/country/marketing/lifecycle columns.
create or replace function public.customer_profiles_freeze()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if new.id is distinct from old.id
       or new.status is distinct from old.status
       or new.country_code is distinct from old.country_code
       or new.marketing_opt_in is distinct from old.marketing_opt_in
       or new.marketing_opt_in_at is distinct from old.marketing_opt_in_at
       or new.deleted_at is distinct from old.deleted_at
       or new.completeness_email_sent_at is distinct from old.completeness_email_sent_at
       or new.first_login_at is distinct from old.first_login_at
       or new.created_at is distinct from old.created_at then
      raise exception 'Protected customer profile column' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_customer_profiles_freeze on public.customer_profiles;
create trigger trg_customer_profiles_freeze before update on public.customer_profiles
  for each row execute function public.customer_profiles_freeze();

create or replace function public.customer_companies_freeze()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if new.id is distinct from old.id
       or new.status is distinct from old.status
       or new.crm_account_id is distinct from old.crm_account_id
       or new.created_by is distinct from old.created_by
       or new.country_code is distinct from old.country_code
       or new.tax_id is distinct from old.tax_id
       or new.tax_id_type is distinct from old.tax_id_type
       or new.registration is distinct from old.registration
       or new.completed_at is distinct from old.completed_at
       or new.created_at is distinct from old.created_at then
      raise exception 'Protected customer company column' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_customer_companies_freeze on public.customer_companies;
create trigger trg_customer_companies_freeze before update on public.customer_companies
  for each row execute function public.customer_companies_freeze();

-- Members: clients may only change role/status; only an owner touches owner rows.
create or replace function public.company_members_freeze()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if new.company_id is distinct from old.company_id
       or new.user_id is distinct from old.user_id
       or new.invited_by is distinct from old.invited_by
       or new.created_at is distinct from old.created_at then
      raise exception 'Protected company member column' using errcode = '42501';
    end if;
    if (old.role = 'owner' or new.role = 'owner')
       and (new.role is distinct from old.role or new.status is distinct from old.status)
       and not public.customer_has_company_role(old.company_id, array['owner']) then
      raise exception 'Only an owner can change owner memberships' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_company_members_freeze on public.company_members;
create trigger trg_company_members_freeze before update on public.company_members
  for each row execute function public.company_members_freeze();

-- Last active owner can never be demoted, removed or deleted (applies to everyone).
-- Skipped when the company itself is already gone (cascade) or the owner's account is being deleted.
create or replace function public.company_members_last_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.role = 'owner' and old.status = 'active'
     and (tg_op = 'DELETE' or new.role <> 'owner' or new.status <> 'active')
     and exists (select 1 from public.customer_companies c where c.id = old.company_id)
     and not exists (select 1 from public.customer_profiles p where p.id = old.user_id and p.status = 'deleted')
     and not exists (
       select 1 from public.company_members m
       where m.company_id = old.company_id and m.user_id <> old.user_id
         and m.role = 'owner' and m.status = 'active'
     ) then
    raise exception 'last_owner' using errcode = 'P0001';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_company_members_last_owner on public.company_members;
create trigger trg_company_members_last_owner before update or delete on public.company_members
  for each row execute function public.company_members_last_owner();

-- At most one default billing and one default shipping address per company.
create or replace function public.customer_addresses_single_default()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.is_default_billing then
    update public.customer_addresses set is_default_billing = false
    where company_id = new.company_id and id <> new.id and is_default_billing;
  end if;
  if new.is_default_shipping then
    update public.customer_addresses set is_default_shipping = false
    where company_id = new.company_id and id <> new.id and is_default_shipping;
  end if;
  return null;
end;
$$;
drop trigger if exists trg_customer_addresses_single_default on public.customer_addresses;
create trigger trg_customer_addresses_single_default
  after insert or update of is_default_billing, is_default_shipping on public.customer_addresses
  for each row when (pg_trigger_depth() = 0)
  execute function public.customer_addresses_single_default();

-- Address company never changes (client).
create or replace function public.customer_addresses_freeze()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('anon', 'authenticated') and new.company_id is distinct from old.company_id then
    raise exception 'Protected address column' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_customer_addresses_freeze on public.customer_addresses;
create trigger trg_customer_addresses_freeze before update on public.customer_addresses
  for each row execute function public.customer_addresses_freeze();

-- ---------------------------------------------------------------------------
-- RLS: enable + force, privileges, per-command policies
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'customer_profiles', 'customer_companies', 'company_members', 'company_invites',
    'customer_addresses', 'customer_consents', 'customer_audit_log', 'customer_submission_links'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end
$$;

grant select on public.customer_profiles to authenticated;
grant update (full_name, phone_e164, job_title, locale, notify_order_updates, notify_messages)
  on public.customer_profiles to authenticated;
grant select on public.customer_companies to authenticated;
-- tax_id, tax_id_type, registration and completed_at are NOT client-writable: the API validates the
-- document (checksum, uniqueness, anti-enumeration) and writes them with the service role.
grant update (account_type, legal_name, trade_name, tax_id_label, website, phone_e164, default_currency)
  on public.customer_companies to authenticated;
grant select on public.company_members to authenticated;
grant update (role, status) on public.company_members to authenticated;
-- token_hash is never readable by clients (SELECT * from PostgREST fails by design: list columns).
grant select (id, company_id, email, role, expires_at, accepted_at, accepted_by, invited_by, created_at)
  on public.company_invites to authenticated;
grant delete on public.company_invites to authenticated;
grant select, insert, update, delete on public.customer_addresses to authenticated;
grant select on public.customer_consents to authenticated;
grant select on public.customer_audit_log to authenticated;
grant select on public.customer_submission_links to authenticated;

-- customer_profiles
drop policy if exists "Customer reads own profile" on public.customer_profiles;
create policy "Customer reads own profile" on public.customer_profiles
  for select to authenticated using (id = auth.uid());
drop policy if exists "Customer updates own profile" on public.customer_profiles;
create policy "Customer updates own profile" on public.customer_profiles
  for update to authenticated using (id = auth.uid() and status = 'active') with check (id = auth.uid());

-- customer_companies
drop policy if exists "Members read company" on public.customer_companies;
create policy "Members read company" on public.customer_companies
  for select to authenticated using (id in (select public.customer_company_ids()));
drop policy if exists "Owners and admins update company" on public.customer_companies;
create policy "Owners and admins update company" on public.customer_companies
  for update to authenticated
  using (public.customer_has_company_role(id, array['owner', 'admin']) and status = 'active')
  with check (public.customer_has_company_role(id, array['owner', 'admin']));

-- company_members
drop policy if exists "Members read memberships" on public.company_members;
create policy "Members read memberships" on public.company_members
  for select to authenticated
  using (user_id = auth.uid() or company_id in (select public.customer_company_ids()));
drop policy if exists "Owners and admins update memberships" on public.company_members;
create policy "Owners and admins update memberships" on public.company_members
  for update to authenticated
  using (user_id <> auth.uid() and public.customer_has_company_role(company_id, array['owner', 'admin']))
  with check (user_id <> auth.uid() and public.customer_has_company_role(company_id, array['owner', 'admin']));

-- company_invites
drop policy if exists "Owners and admins read invites" on public.company_invites;
create policy "Owners and admins read invites" on public.company_invites
  for select to authenticated using (public.customer_has_company_role(company_id, array['owner', 'admin']));
drop policy if exists "Owners and admins delete invites" on public.company_invites;
create policy "Owners and admins delete invites" on public.company_invites
  for delete to authenticated using (public.customer_has_company_role(company_id, array['owner', 'admin']));

-- customer_addresses
drop policy if exists "Members read addresses" on public.customer_addresses;
create policy "Members read addresses" on public.customer_addresses
  for select to authenticated using (company_id in (select public.customer_company_ids()));
drop policy if exists "Buyers insert addresses" on public.customer_addresses;
create policy "Buyers insert addresses" on public.customer_addresses
  for insert to authenticated
  with check (public.customer_has_company_role(company_id, array['owner', 'admin', 'buyer']));
drop policy if exists "Buyers update addresses" on public.customer_addresses;
create policy "Buyers update addresses" on public.customer_addresses
  for update to authenticated
  using (public.customer_has_company_role(company_id, array['owner', 'admin', 'buyer']))
  with check (public.customer_has_company_role(company_id, array['owner', 'admin', 'buyer']));
drop policy if exists "Buyers delete addresses" on public.customer_addresses;
create policy "Buyers delete addresses" on public.customer_addresses
  for delete to authenticated
  using (public.customer_has_company_role(company_id, array['owner', 'admin', 'buyer']));

-- consents, audit, links: read own only; writes via RPC / service role
drop policy if exists "Customer reads own consents" on public.customer_consents;
create policy "Customer reads own consents" on public.customer_consents
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "Customer reads own audit" on public.customer_audit_log;
create policy "Customer reads own audit" on public.customer_audit_log
  for select to authenticated using (actor_id = auth.uid());
drop policy if exists "Customer reads own submission links" on public.customer_submission_links;
create policy "Customer reads own submission links" on public.customer_submission_links
  for select to authenticated using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------
-- Creates the caller's company and makes them owner. Country rules (documents, formats) are
-- validated by the API (TS registry); this checks integrity only.
create or replace function public.customer_create_company(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_country char(2);
  v_id uuid;
begin
  if v_uid is null or coalesce(auth.role(), '') <> 'authenticated' or not public.is_customer() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.company_members
    where user_id = v_uid and role = 'owner' and status = 'active'
  ) then
    raise exception 'company_already_exists' using errcode = 'P0001';
  end if;
  select country_code into v_country from public.customer_profiles where id = v_uid;

  insert into public.customer_companies (
    account_type, legal_name, trade_name, country_code, tax_id, tax_id_type, tax_id_label,
    registration, website, phone_e164, default_currency, created_by
  ) values (
    coalesce(nullif(p->>'account_type', ''), 'company'),
    trim(p->>'legal_name'),
    nullif(trim(p->>'trade_name'), ''),
    v_country,
    nullif(trim(p->>'tax_id'), ''),
    nullif(p->>'tax_id_type', ''),
    nullif(trim(p->>'tax_id_label'), ''),
    case when jsonb_typeof(p->'registration') = 'object' then p->'registration' else '{}'::jsonb end,
    nullif(trim(p->>'website'), ''),
    nullif(p->>'phone_e164', ''),
    nullif(p->>'default_currency', ''),
    v_uid
  ) returning id into v_id;

  insert into public.company_members (company_id, user_id, role, status)
  values (v_id, v_uid, 'owner', 'active');
  return v_id;
end;
$$;

-- Moves the caller's profile (and companies they own) to another country; documents are
-- country-specific so the tax id and completeness are cleared and must be re-entered.
create or replace function public.customer_update_country(p_country text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or coalesce(auth.role(), '') <> 'authenticated' or not public.is_customer() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_country is null or p_country !~ '^[A-Z]{2}$' then
    raise exception 'invalid_country' using errcode = '22023';
  end if;
  update public.customer_profiles set country_code = p_country where id = v_uid;
  update public.customer_companies c
     set country_code = p_country, tax_id = null, tax_id_type = null, tax_id_label = null,
         registration = '{}'::jsonb, completed_at = null
   where c.id in (
     select company_id from public.company_members
     where user_id = v_uid and role = 'owner' and status = 'active'
   );
end;
$$;

create or replace function public.customer_record_consent(
  p_kind text, p_version text, p_granted boolean, p_ip_hash text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or coalesce(auth.role(), '') <> 'authenticated' or not public.is_customer() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_kind not in ('privacy', 'terms', 'marketing') or p_version is null or p_granted is null then
    raise exception 'invalid_consent' using errcode = '22023';
  end if;
  insert into public.customer_consents (user_id, kind, version, granted, ip_hash)
  values (v_uid, p_kind, left(p_version, 120), p_granted, p_ip_hash);
  if p_kind = 'marketing' then
    update public.customer_profiles
       set marketing_opt_in = p_granted, marketing_opt_in_at = now()
     where id = v_uid;
  end if;
end;
$$;

-- Service role (bootstrap): links old quote submissions to the verified e-mail. Read-only history.
create or replace function public.customer_link_history(p_user_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_count integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select lower(email) into v_email from auth.users
   where id = p_user_id and email_confirmed_at is not null;
  if v_email is null then
    return 0;
  end if;
  insert into public.customer_submission_links (user_id, submission_id)
  select p_user_id, s.id
    from public.cms_form_submissions s
   where s.type = 'quote' and s.status <> 'spam' and lower(s.data->>'email') = v_email
  on conflict do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Owner/admin invite. p_token_hash is sha256 hex computed by the API; the token is never stored.
create or replace function public.customer_invite_member(
  p_company uuid, p_email text, p_role text, p_token_hash text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null or coalesce(auth.role(), '') <> 'authenticated' or not public.is_customer() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_role not in ('owner', 'admin', 'buyer', 'viewer')
     or p_email is null or p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
     or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_invite' using errcode = '22023';
  end if;
  if not public.customer_has_company_role(
       p_company, case when p_role = 'owner' then array['owner'] else array['owner', 'admin'] end
     ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.customer_companies
    where id = p_company and account_type = 'company' and status = 'active' and completed_at is not null
  ) then
    -- Incomplete companies cannot invite (limits spam through unverified accounts).
    raise exception 'team_not_available' using errcode = 'P0001';
  end if;
  -- DB-side cap shared by every instance: 20 invite create/resend events per company per hour.
  if (select count(*) from public.customer_audit_log
       where company_id = p_company and action in ('invite.create', 'invite.resend')
         and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'invite_rate_limited' using errcode = 'P0001';
  end if;
  delete from public.company_invites
   where company_id = p_company and email = lower(p_email) and accepted_at is null;
  insert into public.company_invites (company_id, email, role, token_hash, invited_by)
  values (p_company, lower(p_email), p_role, p_token_hash, v_uid)
  returning id into v_id;
  return v_id;
end;
$$;

-- The invitee must be signed in with the verified e-mail the invite was sent to.
create or replace function public.customer_accept_invite(p_token_hash text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_inv public.company_invites%rowtype;
begin
  if v_uid is null or coalesce(auth.role(), '') <> 'authenticated' or not public.is_customer() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select lower(email) into v_email from auth.users
   where id = v_uid and email_confirmed_at is not null;
  select * into v_inv from public.company_invites
   where token_hash = p_token_hash and accepted_at is null and expires_at > now()
   for update;
  if not found or v_email is null or v_inv.email <> v_email then
    raise exception 'invite_invalid' using errcode = 'P0001';
  end if;
  insert into public.company_members (company_id, user_id, role, status, invited_by)
  values (v_inv.company_id, v_uid, v_inv.role, 'active', v_inv.invited_by)
  on conflict (company_id, user_id) do update
    set role = excluded.role, status = 'active', invited_by = excluded.invited_by
    where public.company_members.status = 'removed';
  update public.company_invites set accepted_at = now(), accepted_by = v_uid where id = v_inv.id;
  return v_inv.company_id;
end;
$$;

revoke all on function public.customer_create_company(jsonb) from public, anon;
revoke all on function public.customer_update_country(text) from public, anon;
revoke all on function public.customer_record_consent(text, text, boolean, text) from public, anon;
revoke all on function public.customer_link_history(uuid) from public, anon, authenticated;
revoke all on function public.customer_invite_member(uuid, text, text, text) from public, anon;
revoke all on function public.customer_accept_invite(text) from public, anon;
grant execute on function public.customer_create_company(jsonb) to authenticated;
grant execute on function public.customer_update_country(text) to authenticated;
grant execute on function public.customer_record_consent(text, text, boolean, text) to authenticated;
grant execute on function public.customer_link_history(uuid) to service_role;
grant execute on function public.customer_invite_member(uuid, text, text, text) to authenticated;
grant execute on function public.customer_accept_invite(text) to authenticated;

commit;
