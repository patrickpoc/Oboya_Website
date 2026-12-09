-- Customer accounts, part 2/6: RFQ orders, items, quote versions, events, messages, RPCs.
--
-- customer_orders is the customer-facing source of truth; the inbox row in cms_form_submissions
-- (type 'quote') is created in the same transaction and kept in sync on every transition.
-- Clients can only read (and post/mark-read messages): every state change goes through the
-- SECURITY DEFINER RPCs below. Staff actions are service role only.
-- CRM outbound sync (plan 2.4): each transition resets crm_status_sync_* to 'pending'; the app
-- pushes the new status to the CRM and writes the result back with the service role.
-- Idempotent: safe to run more than once.

begin;
set local lock_timeout = '5s';

create table if not exists public.customer_orders (
  id uuid primary key default gen_random_uuid(),
  reference text not null check (reference ~ '^[A-Za-z0-9-]{3,40}$'),
  kind text not null default 'rfq' check (kind in ('rfq', 'purchase')),
  status text not null default 'submitted' check (status in (
    'submitted', 'under_review', 'quoted', 'revision_requested', 'accepted', 'declined',
    'expired', 'cancelled', 'in_production', 'shipped', 'delivered', 'closed'
  )),
  company_id uuid not null references public.customer_companies(id) on delete restrict,
  created_by uuid references auth.users(id) on delete set null,
  submission_id uuid references public.cms_form_submissions(id) on delete set null,
  account_type text not null check (account_type in ('company', 'individual')),
  country_code char(2) not null check (country_code ~ '^[A-Z]{2}$'),
  country_rule_version text,
  currency text check (currency is null or currency ~ '^[A-Z]{3}$'),
  contact_name text,
  contact_email text,
  contact_phone text,
  billing_address jsonb,
  shipping_address jsonb,
  notes text check (notes is null or char_length(notes) <= 5000),
  assignee_id text,
  assignee_name text,
  needs_staff_action boolean not null default true,
  current_quote_version integer not null default 0,
  quote_valid_until timestamptz,
  quote_reminder_sent_at timestamptz,
  accepted_at timestamptz,
  closed_at timestamptz,
  payment_status text,
  fulfillment_status text,
  crm_status_sync_status text not null default 'skipped'
    check (crm_status_sync_status in ('pending', 'sent', 'failed', 'skipped')),
  crm_status_sync_attempts integer not null default 0,
  crm_status_sync_last_error text,
  crm_status_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists customer_orders_reference_uidx on public.customer_orders (reference);
create unique index if not exists customer_orders_submission_uidx
  on public.customer_orders (submission_id) where submission_id is not null;
create index if not exists customer_orders_company_idx on public.customer_orders (company_id, created_at desc);
create index if not exists customer_orders_status_idx on public.customer_orders (status, created_at desc);
create index if not exists customer_orders_action_idx
  on public.customer_orders (created_at desc) where needs_staff_action;
create index if not exists customer_orders_quote_expiry_idx
  on public.customer_orders (quote_valid_until) where status = 'quoted';
create index if not exists customer_orders_crm_pending_idx
  on public.customer_orders (updated_at) where crm_status_sync_status = 'pending';

create table if not exists public.customer_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.customer_orders(id) on delete cascade,
  position integer not null default 0,
  sku text not null check (char_length(sku) between 1 and 120), -- product id === sku
  name text not null check (char_length(name) <= 300),
  quantity numeric not null check (quantity > 0),
  unit text,
  unit_price numeric check (unit_price is null or unit_price >= 0),
  currency text check (currency is null or currency ~ '^[A-Z]{3}$'),
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists customer_order_items_order_idx on public.customer_order_items (order_id, position);

create table if not exists public.customer_quote_versions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.customer_orders(id) on delete cascade,
  version integer not null check (version > 0),
  status text not null default 'published'
    check (status in ('draft', 'published', 'superseded', 'accepted', 'declined', 'expired')),
  currency text check (currency is null or currency ~ '^[A-Z]{3}$'),
  lines jsonb not null default '[]'::jsonb,
  total numeric check (total is null or total >= 0),
  customer_note text check (customer_note is null or char_length(customer_note) <= 5000),
  valid_until timestamptz,
  document_path text, -- customer-documents bucket: company/{company_id}/...
  published_by uuid,
  published_by_label text,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  unique (order_id, version)
);

create table if not exists public.customer_order_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.customer_orders(id) on delete cascade,
  kind text not null,
  from_status text,
  to_status text,
  actor_type text not null check (actor_type in ('customer', 'staff', 'system')),
  actor_id text,
  actor_label text, -- staff display name, never an e-mail
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists customer_order_events_order_idx
  on public.customer_order_events (order_id, created_at);

create table if not exists public.customer_order_messages (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.customer_orders(id) on delete cascade,
  author_type text not null check (author_type in ('customer', 'staff')),
  author_id uuid,
  author_label text,
  body text not null check (char_length(body) between 1 and 5000),
  read_by_customer_at timestamptz,
  read_by_staff_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists customer_order_messages_order_idx
  on public.customer_order_messages (order_id, created_at);

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
drop trigger if exists trg_customer_orders_touch on public.customer_orders;
create trigger trg_customer_orders_touch before update on public.customer_orders
  for each row execute function public.customer_touch_updated_at();

-- Clients can never write orders directly (no policy either): defense in depth.
create or replace function public.customer_orders_client_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('anon', 'authenticated') then
    raise exception 'Orders change only through RPCs' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;
drop trigger if exists trg_customer_orders_client_guard on public.customer_orders;
create trigger trg_customer_orders_client_guard before insert or update or delete on public.customer_orders
  for each row execute function public.customer_orders_client_guard();

-- Item snapshots are immutable.
create or replace function public.customer_order_items_immutable()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  raise exception 'Order items are immutable' using errcode = '42501';
end;
$$;
drop trigger if exists trg_customer_order_items_immutable on public.customer_order_items;
create trigger trg_customer_order_items_immutable before update on public.customer_order_items
  for each row execute function public.customer_order_items_immutable();

-- Customer messages: label/author/read flags are set server-side; only read_by_customer_at is updatable.
create or replace function public.customer_order_messages_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.author_type := 'customer';
      new.author_id := auth.uid();
      new.author_label := coalesce(
        nullif((select full_name from public.customer_profiles where id = auth.uid()), ''), 'Customer'
      );
      new.read_by_customer_at := now();
      new.read_by_staff_at := null;
      new.created_at := now();
    else
      if new.order_id is distinct from old.order_id or new.author_type is distinct from old.author_type
         or new.author_id is distinct from old.author_id or new.author_label is distinct from old.author_label
         or new.body is distinct from old.body or new.read_by_staff_at is distinct from old.read_by_staff_at
         or new.created_at is distinct from old.created_at then
        raise exception 'Protected message column' using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_customer_order_messages_guard on public.customer_order_messages;
create trigger trg_customer_order_messages_guard before insert or update on public.customer_order_messages
  for each row execute function public.customer_order_messages_guard();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'customer_orders', 'customer_order_items', 'customer_quote_versions',
    'customer_order_events', 'customer_order_messages'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end
$$;
-- No client INSERT on messages: the API validates, rate-limits (DB-side count) and inserts with the service role.
grant update (read_by_customer_at) on public.customer_order_messages to authenticated;

drop policy if exists "Members read orders" on public.customer_orders;
create policy "Members read orders" on public.customer_orders
  for select to authenticated using (company_id in (select public.customer_company_ids()));

drop policy if exists "Members read order items" on public.customer_order_items;
create policy "Members read order items" on public.customer_order_items
  for select to authenticated
  using (exists (select 1 from public.customer_orders o where o.id = order_id));

drop policy if exists "Members read published quote versions" on public.customer_quote_versions;
create policy "Members read published quote versions" on public.customer_quote_versions
  for select to authenticated
  using (status <> 'draft' and exists (select 1 from public.customer_orders o where o.id = order_id));

drop policy if exists "Members read order events" on public.customer_order_events;
create policy "Members read order events" on public.customer_order_events
  for select to authenticated
  using (exists (select 1 from public.customer_orders o where o.id = order_id));

drop policy if exists "Members read order messages" on public.customer_order_messages;
create policy "Members read order messages" on public.customer_order_messages
  for select to authenticated
  using (exists (select 1 from public.customer_orders o where o.id = order_id));
drop policy if exists "Buyers post order messages" on public.customer_order_messages;
drop policy if exists "Members mark messages read" on public.customer_order_messages;
create policy "Members mark messages read" on public.customer_order_messages
  for update to authenticated
  using (exists (select 1 from public.customer_orders o where o.id = order_id))
  with check (exists (select 1 from public.customer_orders o where o.id = order_id));

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------
create or replace function public.customer_order_inbox_status(p_status text)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when p_status = 'submitted' then 'new'
    when p_status in ('under_review', 'revision_requested') then 'in_progress'
    when p_status = 'quoted' then 'replied'
    when p_status in ('accepted', 'in_production', 'shipped', 'delivered') then 'converted'
    else 'archived'
  end;
$$;

-- Service role. One transaction: order + items + event + inbox submission. The API has already
-- validated country rules, prices against the catalogue and the captcha; membership is re-checked here.
create or replace function public.customer_create_order(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid;
  v_company public.customer_companies%rowtype;
  v_ref text := p->>'reference';
  v_order uuid := gen_random_uuid();
  v_sub uuid;
  v_items jsonb := p->'items';
  v_data jsonb;
  v_n integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  begin
    v_user := (p->>'user_id')::uuid;
    select * into v_company from public.customer_companies where id = (p->>'company_id')::uuid;
  exception when invalid_text_representation then
    raise exception 'invalid_order' using errcode = '22023';
  end;
  if v_ref is null or v_ref !~ '^[A-Za-z0-9-]{3,40}$'
     or jsonb_typeof(v_items) <> 'array'
     or jsonb_array_length(v_items) not between 1 and 200 then
    raise exception 'invalid_order' using errcode = '22023';
  end if;
  if v_company.id is null or v_company.status <> 'active' then
    raise exception 'company_not_active' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.company_members m
    join public.customer_profiles pr on pr.id = m.user_id and pr.status = 'active'
    where m.company_id = v_company.id and m.user_id = v_user and m.status = 'active'
      and m.role in ('owner', 'admin', 'buyer')
  ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  v_data := coalesce(
    case when jsonb_typeof(p->'submission_data') = 'object' then p->'submission_data' end, '{}'::jsonb
  ) || jsonb_build_object('referenceId', v_ref, 'customerOrderId', v_order);
  insert into public.cms_form_submissions (type, status, data)
  values ('quote', 'new', v_data)
  returning id into v_sub;

  insert into public.customer_orders (
    id, reference, company_id, created_by, submission_id, account_type, country_code,
    country_rule_version, currency, contact_name, contact_email, contact_phone,
    billing_address, shipping_address, notes
  ) values (
    v_order, v_ref, v_company.id, v_user, v_sub, v_company.account_type, v_company.country_code,
    nullif(p->>'country_rule_version', ''), nullif(p->>'currency', ''),
    nullif(p#>>'{contact,name}', ''), lower(nullif(p#>>'{contact,email}', '')), nullif(p#>>'{contact,phone}', ''),
    p->'billing_address', p->'shipping_address', nullif(left(p->>'notes', 5000), '')
  );

  insert into public.customer_order_items (order_id, position, sku, name, quantity, unit, unit_price, currency, meta)
  select v_order, (i.ord - 1)::int, i.item->>'sku', left(coalesce(i.item->>'name', i.item->>'sku'), 300),
         (i.item->>'quantity')::numeric, nullif(i.item->>'unit', ''),
         (nullif(i.item->>'unit_price', ''))::numeric, nullif(i.item->>'currency', ''),
         case when jsonb_typeof(i.item->'meta') = 'object' then i.item->'meta' else '{}'::jsonb end
  from jsonb_array_elements(v_items) with ordinality as i(item, ord);
  get diagnostics v_n = row_count;

  insert into public.customer_order_events (order_id, kind, to_status, actor_type, actor_id, actor_label, meta)
  values (v_order, 'submitted', 'submitted', 'customer', v_user::text,
          coalesce(nullif((select full_name from public.customer_profiles where id = v_user), ''), 'Customer'),
          jsonb_build_object('items', v_n));

  return jsonb_build_object('order_id', v_order, 'submission_id', v_sub, 'reference', v_ref);
end;
$$;

-- Customer actions (cancel, request_revision, accept, decline) need role >= buyer on the order's
-- company; staff actions (start_review, cancel, expire, start_production, ship, deliver, close)
-- need the service role and carry actor_id/actor_label in p_payload.
create or replace function public.customer_order_transition(
  p_order_id uuid, p_action text, p_payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := coalesce(auth.role(), '');
  v_uid uuid := auth.uid();
  v_staff boolean := v_role = 'service_role';
  v_order public.customer_orders%rowtype;
  v_from text;
  v_to text;
  v_type text;
  v_actor_id text;
  v_label text;
  v_msg text;
begin
  p_payload := coalesce(p_payload, '{}'::jsonb);
  if not v_staff and (v_uid is null or v_role <> 'authenticated' or not public.is_customer()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into v_order from public.customer_orders where id = p_order_id for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0002';
  end if;
  v_from := v_order.status;

  if v_staff then
    v_type := 'staff';
    v_actor_id := nullif(p_payload->>'actor_id', '');
    v_label := coalesce(nullif(trim(p_payload->>'actor_label'), ''), 'Oboya Sales');
    v_to := case
      when p_action = 'start_review' and v_from = 'submitted' then 'under_review'
      when p_action = 'cancel' and v_from in ('submitted', 'under_review') then 'cancelled'
      when p_action = 'expire' and v_from = 'quoted' then 'expired'
      when p_action = 'start_production' and v_from = 'accepted' then 'in_production'
      when p_action = 'ship' and v_from = 'in_production' then 'shipped'
      when p_action = 'deliver' and v_from = 'shipped' then 'delivered'
      when p_action = 'close' and v_from in ('accepted', 'declined', 'cancelled', 'expired', 'delivered') then 'closed'
    end;
  else
    if not public.customer_has_company_role(v_order.company_id, array['owner', 'admin', 'buyer']) then
      raise exception 'forbidden' using errcode = '42501';
    end if;
    v_type := 'customer';
    v_actor_id := v_uid::text;
    v_label := coalesce(nullif((select full_name from public.customer_profiles where id = v_uid), ''), 'Customer');
    v_to := case
      when p_action = 'cancel' and v_from in ('submitted', 'under_review') then 'cancelled'
      when p_action = 'request_revision' and v_from = 'quoted' then 'revision_requested'
      when p_action = 'accept' and v_from = 'quoted' then 'accepted'
      when p_action = 'decline' and v_from = 'quoted' then 'declined'
    end;
    if p_action = 'accept' then
      if v_order.quote_valid_until is not null and v_order.quote_valid_until < now() then
        raise exception 'quote_expired' using errcode = 'P0001';
      end if;
      if coalesce(p_payload->>'consent', '') <> 'true' then
        raise exception 'consent_required' using errcode = 'P0001';
      end if;
    end if;
  end if;

  if v_to is null then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;

  update public.customer_orders set
    status = v_to,
    needs_staff_action = v_to in ('submitted', 'revision_requested', 'expired'),
    accepted_at = case when v_to = 'accepted' then now() else accepted_at end,
    closed_at = case when v_to in ('closed', 'cancelled') then now() else closed_at end,
    crm_status_sync_status = 'pending',
    crm_status_sync_attempts = 0,
    crm_status_sync_last_error = null,
    crm_status_synced_at = null
  where id = v_order.id;

  update public.customer_quote_versions
     set status = case v_to when 'accepted' then 'accepted' when 'declined' then 'declined' else 'expired' end
   where order_id = v_order.id and version = v_order.current_quote_version and status = 'published'
     and v_to in ('accepted', 'declined', 'expired');

  if p_action = 'accept' then
    insert into public.customer_consents (user_id, kind, version, granted, ip_hash)
    values (v_uid, 'quote_acceptance', left(v_order.reference || ':v' || v_order.current_quote_version, 120),
            true, nullif(p_payload->>'ip_hash', ''));
  end if;

  v_msg := nullif(left(trim(coalesce(p_payload->>'message', '')), 5000), '');
  if v_type = 'customer' and v_msg is not null and p_action in ('request_revision', 'decline') then
    insert into public.customer_order_messages (order_id, author_type, author_id, author_label, body, read_by_customer_at)
    values (v_order.id, 'customer', v_uid, v_label, v_msg, now());
  end if;

  update public.cms_form_submissions
     set status = public.customer_order_inbox_status(v_to), updated_at = now(), last_activity_at = now()
   where id = v_order.submission_id and status <> 'spam';

  insert into public.customer_order_events (order_id, kind, from_status, to_status, actor_type, actor_id, actor_label, meta)
  values (v_order.id, p_action, v_from, v_to, v_type, v_actor_id, v_label, '{}'::jsonb);

  return (select to_jsonb(o) from public.customer_orders o where o.id = v_order.id);
end;
$$;

-- Service role: supersede the current version and publish vN+1 (status -> quoted).
create or replace function public.customer_publish_quote_version(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.customer_orders%rowtype;
  v_ver integer;
  v_id uuid;
  v_valid timestamptz;
  v_label text := coalesce(nullif(trim(p->>'actor_label'), ''), 'Oboya Sales');
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into v_order from public.customer_orders where id = (p->>'order_id')::uuid for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0002';
  end if;
  if v_order.status not in ('under_review', 'revision_requested', 'expired') then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  v_valid := coalesce(
    nullif(p->>'valid_until', '')::timestamptz,
    now() + make_interval(days => least(greatest(coalesce((p->>'validity_days')::int, 15), 1), 120))
  );
  if v_valid <= now() then
    raise exception 'invalid_validity' using errcode = '22023';
  end if;
  if jsonb_typeof(p->'lines') is distinct from 'array' then
    raise exception 'invalid_quote' using errcode = '22023';
  end if;
  v_ver := v_order.current_quote_version + 1;

  update public.customer_quote_versions set status = 'superseded'
   where order_id = v_order.id and status in ('published', 'declined', 'expired');

  insert into public.customer_quote_versions (
    order_id, version, status, currency, lines, total, customer_note, valid_until,
    document_path, published_by, published_by_label, published_at
  ) values (
    v_order.id, v_ver, 'published', nullif(p->>'currency', ''), p->'lines',
    nullif(p->>'total', '')::numeric, nullif(left(p->>'customer_note', 5000), ''), v_valid,
    nullif(p->>'document_path', ''), nullif(p->>'actor_id', '')::uuid, v_label, now()
  ) returning id into v_id;

  update public.customer_orders set
    status = 'quoted', current_quote_version = v_ver, quote_valid_until = v_valid,
    quote_reminder_sent_at = null, needs_staff_action = false,
    crm_status_sync_status = 'pending', crm_status_sync_attempts = 0,
    crm_status_sync_last_error = null, crm_status_synced_at = null
  where id = v_order.id;

  update public.cms_form_submissions
     set status = public.customer_order_inbox_status('quoted'), updated_at = now(), last_activity_at = now()
   where id = v_order.submission_id and status <> 'spam';

  insert into public.customer_order_events (order_id, kind, from_status, to_status, actor_type, actor_id, actor_label, meta)
  values (v_order.id, 'quote_published', v_order.status, 'quoted', 'staff', nullif(p->>'actor_id', ''), v_label,
          jsonb_build_object('version', v_ver, 'valid_until', v_valid));

  return jsonb_build_object('version_id', v_id, 'version', v_ver, 'valid_until', v_valid);
end;
$$;

-- Service role (cron): expire overdue quotes and return reminder candidates; the API only enqueues
-- e-mails from the result (never sends inline).
create or replace function public.customer_expire_quotes(p_reminder_days integer default 3)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_expired jsonb;
  v_reminders jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  with exp as (
    update public.customer_orders set
      status = 'expired', needs_staff_action = true,
      crm_status_sync_status = 'pending', crm_status_sync_attempts = 0,
      crm_status_sync_last_error = null, crm_status_synced_at = null
    where status = 'quoted' and quote_valid_until is not null and quote_valid_until < now()
    returning id, reference, company_id, submission_id, current_quote_version
  ), ver as (
    update public.customer_quote_versions v set status = 'expired'
    from exp where v.order_id = exp.id and v.version = exp.current_quote_version and v.status = 'published'
    returning v.id
  ), sub as (
    update public.cms_form_submissions s
       set status = public.customer_order_inbox_status('expired'), updated_at = now(), last_activity_at = now()
    from exp where s.id = exp.submission_id and s.status <> 'spam'
    returning s.id
  ), ev as (
    insert into public.customer_order_events (order_id, kind, from_status, to_status, actor_type, actor_label)
    select id, 'expired', 'quoted', 'expired', 'system', 'System' from exp
    returning id
  )
  select coalesce(jsonb_agg(jsonb_build_object('order_id', id, 'reference', reference, 'company_id', company_id)), '[]'::jsonb)
    into v_expired from exp;

  if coalesce(p_reminder_days, 0) > 0 then
    with rem as (
      update public.customer_orders set quote_reminder_sent_at = now()
      where status = 'quoted' and quote_reminder_sent_at is null
        and quote_valid_until is not null and quote_valid_until > now()
        and quote_valid_until <= now() + make_interval(days => least(p_reminder_days, 30))
      returning id, reference, company_id, quote_valid_until
    )
    select coalesce(jsonb_agg(jsonb_build_object(
             'order_id', id, 'reference', reference, 'company_id', company_id, 'valid_until', quote_valid_until)), '[]'::jsonb)
      into v_reminders from rem;
  else
    v_reminders := '[]'::jsonb;
  end if;

  return jsonb_build_object('expired', v_expired, 'reminders', v_reminders);
end;
$$;

revoke all on function public.customer_order_inbox_status(text) from public, anon;
revoke all on function public.customer_create_order(jsonb) from public, anon, authenticated;
revoke all on function public.customer_order_transition(uuid, text, jsonb) from public, anon;
revoke all on function public.customer_publish_quote_version(jsonb) from public, anon, authenticated;
revoke all on function public.customer_expire_quotes(integer) from public, anon, authenticated;
grant execute on function public.customer_order_inbox_status(text) to authenticated, service_role;
grant execute on function public.customer_create_order(jsonb) to service_role;
grant execute on function public.customer_order_transition(uuid, text, jsonb) to authenticated, service_role;
grant execute on function public.customer_publish_quote_version(jsonb) to service_role;
grant execute on function public.customer_expire_quotes(integer) to service_role;

commit;
