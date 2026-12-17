-- Payments, part 2/2: stock reservation, attempt creation, idempotent event application, order transitions.
-- Run after 2026121701_integration_outbox.sql and 2026121702_payments_core.sql.
-- Stock model: reserved (decremented) when the attempt is created, released on expired/cancelled (a card rejection keeps it:
-- the buyer may retry another method inside the same live preference),
-- kept on approved, returned on a full refund before shipping. Idempotent. No DO blocks.

begin;
set local lock_timeout = '5s';

create or replace function public.payment_status_rank(p_status text)
returns integer
language sql
immutable
set search_path = public
as $$
  select case p_status
    when 'created' then 0
    when 'redirected' then 1
    when 'pending' then 2
    when 'rejected' then 2
    when 'expired' then 3
    when 'cancelled' then 3
    when 'approved' then 4
    when 'in_mediation' then 5
    when 'partially_refunded' then 6
    when 'refunded' then 7
    when 'charged_back' then 8
    else null
  end;
$$;

-- mode: 'reserve' (checked decrement, raises insufficient_stock), 'force' (decrement, may go negative;
-- returns true when it did), 'release' (increment back). Only limited-stock products are touched.
create or replace function public.payment_stock_adjust(p_order uuid, p_mode text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_n integer;
  v_negative boolean := false;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  for r in
    select i.meta->>'productId' as pid, ceil(sum(i.quantity))::integer as qty
    from public.customer_order_items i
    where i.order_id = p_order and coalesce(i.meta->>'productId', '') <> ''
    group by 1
    order by 1
  loop
    if p_mode = 'reserve' then
      update public.cms_products set stock_quantity = stock_quantity - r.qty
       where id = r.pid and unlimited_stock = false and stock_quantity is not null and stock_quantity >= r.qty;
      get diagnostics v_n = row_count;
      if v_n = 0 and exists (
        select 1 from public.cms_products where id = r.pid and unlimited_stock = false and stock_quantity is not null
      ) then
        raise exception 'insufficient_stock' using errcode = 'P0001', detail = r.pid;
      end if;
    elsif p_mode = 'force' then
      update public.cms_products set stock_quantity = stock_quantity - r.qty
       where id = r.pid and unlimited_stock = false and stock_quantity is not null;
      if found and (select stock_quantity from public.cms_products where id = r.pid) < 0 then
        v_negative := true;
      end if;
    elsif p_mode = 'release' then
      update public.cms_products set stock_quantity = stock_quantity + r.qty
       where id = r.pid and unlimited_stock = false and stock_quantity is not null;
    else
      raise exception 'invalid_mode' using errcode = '22023';
    end if;
  end loop;
  return v_negative;
end;
$$;

-- Service role. One transaction: (new order | existing awaiting_payment order) + attempt + stock reservation.
-- Server has already re-priced items from the catalogue; the amount is recomputed here from the item rows.
create or replace function public.payment_create_attempt(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid;
  v_company public.customer_companies%rowtype;
  v_account public.payment_gateway_accounts%rowtype;
  v_order public.customer_orders%rowtype;
  v_order_id uuid;
  v_ref text;
  v_items jsonb := p->'items';
  v_amount numeric(14, 2);
  v_n integer;
  v_att public.payment_attempts%rowtype;
  v_attempt uuid := gen_random_uuid();
  v_currency text;
  v_key text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  begin
    v_user := (p->>'user_id')::uuid;
    select * into v_company from public.customer_companies where id = (p->>'company_id')::uuid for update;
    select * into v_account from public.payment_gateway_accounts where id = (p->>'account_id')::uuid;
  exception when invalid_text_representation then
    raise exception 'invalid_order' using errcode = '22023';
  end;
  if v_company.id is null or v_company.status <> 'active' then
    raise exception 'company_not_active' using errcode = 'P0001';
  end if;
  if v_account.id is null or not v_account.enabled then
    raise exception 'gateway_disabled' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.company_members m
    join public.customer_profiles pr on pr.id = m.user_id and pr.status = 'active'
    where m.company_id = v_company.id and m.user_id = v_user and m.status = 'active'
      and m.role in ('owner', 'admin', 'buyer')
  ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  -- The company row lock above serialises concurrent starts, so the dedupe and cap below cannot race.
  -- Double-click guard: same company + client key within 24h returns the first attempt (not for dead attempts).
  v_key := nullif(left(p->>'client_key', 120), '');
  if v_key is not null then
    select a.* into v_att from public.payment_attempts a
      join public.customer_orders o on o.id = a.order_id
     where o.company_id = v_company.id and a.client_key = v_key and a.created_at > now() - interval '24 hours'
       and a.status in ('created', 'redirected', 'pending', 'rejected', 'approved')
     order by a.created_at desc limit 1;
    if found and v_att.status = 'approved' then
      return jsonb_build_object('already_paid', true, 'order_id', v_att.order_id, 'attempt_id', v_att.id);
    end if;
    if found then
      return jsonb_build_object('reused', true, 'order_id', v_att.order_id, 'attempt_id', v_att.id,
        'reference', (select reference from public.customer_orders where id = v_att.order_id),
        'redirect_url', v_att.redirect_url);
    end if;
  end if;

  if nullif(p->>'order_id', '') is not null then
    -- Retry / reuse on an existing order.
    select * into v_order from public.customer_orders where id = (p->>'order_id')::uuid for update;
    if not found or v_order.company_id <> v_company.id or v_order.kind <> 'purchase'
       or v_order.status <> 'awaiting_payment' then
      raise exception 'invalid_order_state' using errcode = 'P0001';
    end if;
    select * into v_att from public.payment_attempts
     where order_id = v_order.id and status in ('created', 'redirected', 'pending', 'rejected')
       and (expires_at is null or expires_at > now())
     order by attempt_no desc limit 1;
    if found and v_att.redirect_url is not null then
      return jsonb_build_object('reused', true, 'order_id', v_order.id, 'attempt_id', v_att.id,
        'reference', v_order.reference, 'redirect_url', v_att.redirect_url);
    end if;
    -- Stale open attempts are closed so their stock goes back before reserving again.
    for v_att in
      select * from public.payment_attempts
       where order_id = v_order.id and status in ('created', 'redirected', 'rejected') for update
    loop
      update public.payment_attempts set status = 'cancelled' where id = v_att.id;
      if v_att.stock_state = 'reserved' then
        perform public.payment_stock_adjust(v_order.id, 'release');
        update public.payment_attempts set stock_state = 'released' where id = v_att.id;
      end if;
    end loop;
    if exists (select 1 from public.payment_attempts where order_id = v_order.id and status = 'pending') then
      raise exception 'payment_in_progress' using errcode = 'P0001';
    end if;
    v_order_id := v_order.id;
    v_ref := v_order.reference;
    v_currency := v_order.currency;
    select coalesce(sum(round(quantity * unit_price, 2)), 0) into v_amount
      from public.customer_order_items where order_id = v_order_id;
  else
    v_ref := nullif(p->>'reference', '');
    if v_ref is null then
      v_ref := 'PAY-' || upper(v_company.country_code) || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    end if;
    v_currency := nullif(p->>'currency', '');
    if v_ref !~ '^[A-Za-z0-9-]{3,40}$' or jsonb_typeof(v_items) <> 'array'
       or jsonb_array_length(v_items) not between 1 and 200 or v_currency is null then
      raise exception 'invalid_order' using errcode = '22023';
    end if;
    if exists (
      select 1 from jsonb_array_elements(v_items) e
      where coalesce((nullif(e->>'unit_price', ''))::numeric, 0) <= 0 or coalesce((e->>'quantity')::numeric, 0) <= 0
    ) then
      raise exception 'invalid_order' using errcode = '22023';
    end if;
    select coalesce(sum(round((e->>'quantity')::numeric * (e->>'unit_price')::numeric, 2)), 0) into v_amount
      from jsonb_array_elements(v_items) e;
    v_order_id := gen_random_uuid();
    insert into public.customer_orders (
      id, reference, kind, status, payment_status, company_id, created_by, account_type, country_code,
      country_rule_version, currency, contact_name, contact_email, contact_phone,
      billing_address, shipping_address, notes, needs_staff_action, total_amount,
      payment_gateway
    ) values (
      v_order_id, v_ref, 'purchase', 'awaiting_payment', 'pending', v_company.id, v_user, v_company.account_type,
      v_company.country_code, nullif(p->>'country_rule_version', ''), v_currency,
      nullif(p#>>'{contact,name}', ''), lower(nullif(p#>>'{contact,email}', '')), nullif(p#>>'{contact,phone}', ''),
      p->'billing_address', p->'shipping_address', nullif(left(p->>'notes', 5000), ''), false, v_amount,
      v_account.gateway
    );
    insert into public.customer_order_items (order_id, position, sku, name, quantity, unit, unit_price, currency, meta)
    select v_order_id, (i.ord - 1)::int, i.item->>'sku', left(coalesce(i.item->>'name', i.item->>'sku'), 300),
           (i.item->>'quantity')::numeric, nullif(i.item->>'unit', ''),
           (nullif(i.item->>'unit_price', ''))::numeric, nullif(i.item->>'currency', ''),
           case when jsonb_typeof(i.item->'meta') = 'object' then i.item->'meta' else '{}'::jsonb end
    from jsonb_array_elements(v_items) with ordinality as i(item, ord);
    insert into public.customer_order_events (order_id, kind, to_status, actor_type, actor_id, actor_label, meta)
    values (v_order_id, 'purchase_created', 'awaiting_payment', 'customer', v_user::text,
            coalesce(nullif((select full_name from public.customer_profiles where id = v_user), ''), 'Customer'),
            jsonb_build_object('account', v_account.slug, 'amount', v_amount));
  end if;

  if v_amount <= 0 then
    raise exception 'invalid_order' using errcode = '22023';
  end if;
  if p->>'amount' is not null and round((p->>'amount')::numeric, 2) <> v_amount then
    raise exception 'amount_mismatch' using errcode = 'P0001';
  end if;

  if v_currency is distinct from trim(v_account.currency) then
    raise exception 'currency_mismatch' using errcode = 'P0001';
  end if;

  -- At most 3 unpaid starts per company: only attempts still in created/redirected count (a pending Pix/boleto
  -- already has a payment and settles or expires on its own). Stale ones on a retried order were closed above.
  select count(*) into v_n from public.payment_attempts a
    join public.customer_orders o on o.id = a.order_id
   where o.company_id = v_company.id and a.status in ('created', 'redirected')
     and a.stock_state = 'reserved' and (a.expires_at is null or a.expires_at > now());
  if v_n >= 3 then
    raise exception 'too_many_open_attempts' using errcode = 'P0001';
  end if;

  select coalesce(max(attempt_no), 0) + 1 into v_n from public.payment_attempts where order_id = v_order_id;

  perform public.payment_stock_adjust(v_order_id, 'reserve');

  insert into public.payment_attempts (
    id, order_id, account_id, gateway, environment, attempt_no, status, idempotency_key, amount, currency,
    payer, lines_snapshot, allocation, mixed_cart, stock_state, expires_at, client_key
  ) values (
    v_attempt, v_order_id, v_account.id, v_account.gateway, v_account.environment, v_n, 'created',
    v_order_id::text || ':' || v_n::text, v_amount, v_currency,
    coalesce(case when jsonb_typeof(p->'payer') = 'object' then p->'payer' end, '{}'::jsonb),
    (select coalesce(jsonb_agg(to_jsonb(i) - 'id' - 'order_id' order by i.position), '[]'::jsonb)
       from public.customer_order_items i where i.order_id = v_order_id),
    case when jsonb_typeof(p->'allocation') = 'object' then p->'allocation' end,
    coalesce((p->>'mixed_cart')::boolean, false), 'reserved',
    nullif(p->>'expires_at', '')::timestamptz, v_key
  );

  update public.customer_orders set
    payment_attempt_id = v_attempt, payment_gateway = v_account.gateway,
    payment_status = 'pending'
  where id = v_order_id;

  insert into public.integration_outbox (target, event, aggregate_id, idempotency_key, payload)
  select 'crm', 'order.created', v_order_id, 'crm:' || v_order_id::text || ':order.created:' || v_attempt::text,
         jsonb_build_object('order_id', v_order_id, 'attempt_id', v_attempt)
  where v_n = 1
  on conflict (idempotency_key) do nothing;

  return jsonb_build_object('reused', false, 'order_id', v_order_id, 'attempt_id', v_attempt, 'reference', v_ref,
    'amount', v_amount, 'currency', v_currency, 'attempt_no', v_n, 'idempotency_key', v_order_id::text || ':' || v_n::text);
end;
$$;

-- Service role. Monotonic, idempotent transition driven by a re-fetched gateway payment.
create or replace function public.payment_apply_event(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_att public.payment_attempts%rowtype;
  v_order public.customer_orders%rowtype;
  v_new text := p->>'status';
  v_cur_rank integer;
  v_new_rank integer;
  v_pay text;
  v_order_to text;
  v_stock text;
  v_oversold boolean := false;
  v_staff boolean := false;
  v_refunded numeric(14, 2);
  v_event text;
  v_dup boolean := false;
  v_order_id uuid;
  v_other public.payment_attempts%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  v_new_rank := public.payment_status_rank(v_new);
  if v_new_rank is null then
    raise exception 'invalid_status' using errcode = '22023';
  end if;
  -- Lock order first, then attempt (same order as payment_create_attempt / customer_order_transition).
  select order_id into v_order_id from public.payment_attempts where id = (p->>'attempt_id')::uuid;
  if not found then
    raise exception 'attempt_not_found' using errcode = 'P0002';
  end if;
  select * into v_order from public.customer_orders where id = v_order_id for update;
  select * into v_att from public.payment_attempts where id = (p->>'attempt_id')::uuid for update;
  if not found then
    raise exception 'attempt_not_found' using errcode = 'P0002';
  end if;
  v_cur_rank := public.payment_status_rank(v_att.status);

  -- pending <-> rejected share a rank: the buyer can retry inside the same live preference. A rejected
  -- re-fetch of an older payment never overrides a newer pending one.
  if v_new_rank < v_cur_rank
     or (v_new_rank = v_cur_rank and v_new <> v_att.status
         and not (v_new in ('pending', 'rejected') and v_att.status in ('pending', 'rejected')))
     or (v_new = 'rejected' and v_att.status = 'pending'
         and coalesce(p->>'provider_payment_id', '') <> coalesce(v_att.provider_payment_id, '')) then
    return jsonb_build_object('applied', false, 'reason', 'stale', 'status', v_att.status);
  end if;

  v_refunded := coalesce(nullif(p->>'refunded_amount', '')::numeric, v_att.refunded_amount);
  v_stock := v_att.stock_state;

  update public.payment_attempts set
    status = v_new,
    provider_payment_id = coalesce(nullif(p->>'provider_payment_id', ''), provider_payment_id),
    provider_status = coalesce(nullif(p->>'provider_status', ''), provider_status),
    provider_status_detail = coalesce(nullif(p->>'provider_status_detail', ''), provider_status_detail),
    payment_method_id = coalesce(nullif(p->>'payment_method_id', ''), payment_method_id),
    payment_type = coalesce(nullif(p->>'payment_type', ''), payment_type),
    installments = coalesce(nullif(p->>'installments', '')::integer, installments),
    fee_amount = coalesce(nullif(p->>'fee_amount', '')::numeric, fee_amount),
    net_amount = coalesce(nullif(p->>'net_amount', '')::numeric, net_amount),
    refunded_amount = v_refunded,
    approved_at = case when v_new = 'approved' then coalesce(nullif(p->>'approved_at', '')::timestamptz, now()) else approved_at end,
    expires_at = coalesce(nullif(p->>'expires_at', '')::timestamptz, expires_at),
    raw = coalesce(case when jsonb_typeof(p->'raw') = 'object' then p->'raw' end, raw)
  where id = v_att.id;

  -- Same status again: details refreshed above, no side effects (except a larger partial refund).
  if v_new = v_att.status and not (v_new = 'partially_refunded' and v_refunded <> v_att.refunded_amount) then
    return jsonb_build_object('applied', false, 'reason', 'noop', 'status', v_new);
  end if;

  -- Any event on an attempt that is not the order's paying attempt, once another attempt paid it, never touches the
  -- order: only this attempt row and its stock change. A paid-ish event there is a double charge: flag staff.
  v_dup := v_order.payment_attempt_id is not null and v_order.payment_attempt_id <> v_att.id
    and exists (
      select 1 from public.payment_attempts o
       where o.id = v_order.payment_attempt_id and public.payment_status_rank(o.status) >= 4
    );
  if v_dup then
    if v_stock = 'reserved' then
      perform public.payment_stock_adjust(v_order.id, 'release');
      v_stock := 'released';
    end if;
    update public.payment_attempts set stock_state = v_stock where id = v_att.id;
    if v_new_rank >= 4 then
      update public.customer_orders set needs_staff_action = true where id = v_order.id;
      insert into public.customer_order_events (order_id, kind, actor_type, actor_label, meta)
      values (v_order.id, 'duplicate_payment', 'system', 'Payments',
              jsonb_build_object('attempt_id', v_att.id, 'paid_attempt_id', v_order.payment_attempt_id,
                                 'status', v_new, 'amount', v_att.amount));
    end if;
    return jsonb_build_object('applied', true, 'duplicate', true, 'status', v_new, 'order_id', v_order.id,
      'order_status', v_order.status, 'payment_status', v_order.payment_status, 'oversold', false,
      'reference', v_order.reference);
  end if;

  v_order_to := v_order.status;
  if v_new in ('expired', 'cancelled') and v_stock = 'reserved' then
    perform public.payment_stock_adjust(v_order.id, 'release');
    v_stock := 'released';
  elsif v_new = 'approved' then
    if v_stock = 'released' then
      v_oversold := public.payment_stock_adjust(v_order.id, 'force');
    end if;
    v_stock := 'committed';
    if v_order.status in ('awaiting_payment', 'cancelled') then
      v_order_to := 'paid';
    end if;
    v_staff := v_order.status = 'cancelled' or v_oversold;
    -- The order is paid: close its other open attempts and give their reserved stock back.
    for v_other in
      select * from public.payment_attempts
       where order_id = v_order.id and id <> v_att.id and status in ('created', 'redirected', 'pending', 'rejected') for update
    loop
      update public.payment_attempts set status = 'cancelled' where id = v_other.id;
      if v_other.stock_state = 'reserved' then
        perform public.payment_stock_adjust(v_order.id, 'release');
        update public.payment_attempts set stock_state = 'released' where id = v_other.id;
      end if;
    end loop;
  elsif v_new = 'refunded' then
    v_staff := true;
    if v_order.status in ('paid', 'in_production', 'awaiting_payment') then
      v_order_to := 'cancelled';
      if v_stock = 'committed' then
        perform public.payment_stock_adjust(v_order.id, 'release');
        v_stock := 'returned';
      end if;
    end if;
  elsif v_new in ('partially_refunded', 'charged_back', 'in_mediation') then
    v_staff := true;
  end if;

  v_pay := case v_new
    when 'created' then 'pending' when 'redirected' then 'pending' when 'pending' then 'pending'
    when 'approved' then 'paid' when 'rejected' then 'failed' when 'expired' then 'expired'
    when 'cancelled' then 'cancelled' when 'refunded' then 'refunded'
    when 'partially_refunded' then 'partially_refunded' when 'charged_back' then 'charged_back'
    else 'in_mediation' end;

  update public.payment_attempts set stock_state = v_stock where id = v_att.id;

  update public.customer_orders set
    status = v_order_to,
    payment_status = v_pay,
    payment_attempt_id = v_att.id,
    payment_gateway = v_att.gateway,
    paid_at = case when v_new = 'approved' then coalesce(paid_at, now()) else paid_at end,
    refunded_amount = v_refunded,
    needs_staff_action = needs_staff_action or v_staff,
    closed_at = case when v_order_to = 'cancelled' and v_order.status <> 'cancelled' then now() else closed_at end,
    -- Purchase orders reach the CRM only through integration_outbox (v2); the legacy v1 status cron must skip them.
    crm_status_sync_status = crm_status_sync_status
  where id = v_order.id;

  insert into public.customer_order_events (order_id, kind, from_status, to_status, actor_type, actor_label, meta)
  values (v_order.id, 'payment_' || v_new, v_order.status, v_order_to, 'system', 'Payments',
          jsonb_build_object('attempt_id', v_att.id, 'provider_status', p->>'provider_status', 'amount', v_att.amount));
  if v_oversold then
    insert into public.customer_order_events (order_id, kind, actor_type, actor_label, meta)
    values (v_order.id, 'oversold', 'system', 'Payments', jsonb_build_object('attempt_id', v_att.id));
  end if;

  v_event := case
    when v_new = 'approved' then 'order.paid'
    when v_new in ('refunded', 'partially_refunded') then 'order.refunded'
    when v_order_to <> v_order.status then 'order.status_changed'
    else null end;
  if v_event is not null then
    insert into public.integration_outbox (target, event, aggregate_id, idempotency_key, payload)
    values ('crm', v_event, v_order.id,
            'crm:' || v_order.id::text || ':' || v_event || ':' || v_att.id::text || ':' || v_new || ':' || v_refunded::text,
            jsonb_build_object('order_id', v_order.id, 'attempt_id', v_att.id, 'status', v_new, 'payment_status', v_pay))
    on conflict (idempotency_key) do nothing;
  end if;

  return jsonb_build_object('applied', true, 'status', v_new, 'order_id', v_order.id, 'order_status', v_order_to,
    'payment_status', v_pay, 'oversold', v_oversold, 'reference', v_order.reference);
end;
$$;

-- Inbox status gains the two purchase statuses.
create or replace function public.customer_order_inbox_status(p_status text)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when p_status = 'submitted' then 'new'
    when p_status in ('under_review', 'revision_requested', 'awaiting_payment') then 'in_progress'
    when p_status = 'quoted' then 'replied'
    when p_status in ('accepted', 'paid', 'in_production', 'shipped', 'delivered') then 'converted'
    else 'archived'
  end;
$$;

-- Same function as 2026120902 plus: staff cancel from awaiting_payment (releases reserved stock),
-- staff start_production from paid.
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
  v_att record;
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
      when p_action = 'cancel' and v_from in ('submitted', 'under_review', 'awaiting_payment') then 'cancelled'
      when p_action = 'expire' and v_from = 'quoted' then 'expired'
      when p_action = 'start_production' and v_from in ('accepted', 'paid') then 'in_production'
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

  if v_to = 'cancelled' and v_from = 'awaiting_payment' then
    -- Close open attempts and give the reserved stock back. A pending (Pix/boleto) attempt blocks a customer
    -- cancel; staff may cancel it (a late payment then lands as a paid-after-cancel flag via payment_apply_event).
    if not v_staff and exists (select 1 from public.payment_attempts where order_id = v_order.id and status = 'pending') then
      raise exception 'payment_in_progress' using errcode = 'P0001';
    end if;
    for v_att in
      select id, stock_state from public.payment_attempts
       where order_id = v_order.id and status in ('created', 'redirected', 'pending', 'rejected') for update
    loop
      update public.payment_attempts set status = 'cancelled',
             stock_state = case when v_att.stock_state = 'reserved' then 'released' else v_att.stock_state end
       where id = v_att.id;
      if v_att.stock_state = 'reserved' then
        perform public.payment_stock_adjust(v_order.id, 'release');
      end if;
    end loop;
  end if;

  update public.customer_orders set
    status = v_to,
    needs_staff_action = v_to in ('submitted', 'revision_requested', 'expired'),
    accepted_at = case when v_to = 'accepted' then now() else accepted_at end,
    closed_at = case when v_to in ('closed', 'cancelled') then now() else closed_at end,
    payment_status = case when v_to = 'cancelled' and v_from = 'awaiting_payment' then 'cancelled' else payment_status end,
    crm_status_sync_status = case when v_order.kind = 'purchase' then crm_status_sync_status else 'pending' end,
    crm_status_sync_attempts = case when v_order.kind = 'purchase' then crm_status_sync_attempts else 0 end,
    crm_status_sync_last_error = case when v_order.kind = 'purchase' then crm_status_sync_last_error else null end,
    crm_status_synced_at = case when v_order.kind = 'purchase' then crm_status_synced_at else null end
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

revoke all on function public.payment_status_rank(text) from public, anon;
revoke all on function public.payment_stock_adjust(uuid, text) from public, anon, authenticated;
revoke all on function public.payment_create_attempt(jsonb) from public, anon, authenticated;
revoke all on function public.payment_apply_event(jsonb) from public, anon, authenticated;
revoke all on function public.customer_order_inbox_status(text) from public, anon;
revoke all on function public.customer_order_transition(uuid, text, jsonb) from public, anon;
grant execute on function public.payment_status_rank(text) to service_role;
grant execute on function public.payment_stock_adjust(uuid, text) to service_role;
grant execute on function public.payment_create_attempt(jsonb) to service_role;
grant execute on function public.payment_apply_event(jsonb) to service_role;
grant execute on function public.customer_order_inbox_status(text) to authenticated, service_role;
grant execute on function public.customer_order_transition(uuid, text, jsonb) to authenticated, service_role;

commit;
