-- Atomic "make this account the default / mixed-cart account of its (gateway, country) market".
-- The old one is cleared and the new one set inside one function call (one transaction), so a failure
-- can never leave the market without a default. Service role only. Idempotent. No DO blocks.

begin;
set local lock_timeout = '5s';

create or replace function public.payment_set_account_flag(p_account_id uuid, p_flag text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_gateway text;
  v_country char(2);
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_flag not in ('is_default', 'is_mixed_cart_account') then
    raise exception 'invalid_flag' using errcode = '22023';
  end if;
  select gateway, country_code into v_gateway, v_country
    from public.payment_gateway_accounts where id = p_account_id for update;
  if not found then
    raise exception 'account_not_found' using errcode = 'P0002';
  end if;
  if p_flag = 'is_default' then
    update public.payment_gateway_accounts set is_default = false
      where gateway = v_gateway and country_code = v_country and is_default and id <> p_account_id;
    update public.payment_gateway_accounts set is_default = true where id = p_account_id;
  else
    update public.payment_gateway_accounts set is_mixed_cart_account = false
      where gateway = v_gateway and country_code = v_country and is_mixed_cart_account and id <> p_account_id;
    update public.payment_gateway_accounts set is_mixed_cart_account = true where id = p_account_id;
  end if;
end;
$$;

revoke all on function public.payment_set_account_flag(uuid, text) from public, anon, authenticated;
grant execute on function public.payment_set_account_flag(uuid, text) to service_role;

-- Refund reservation. Locks the attempt row, computes what is still refundable (amount minus the larger of the
-- attempt's own refunded_amount and the approved refunds, minus refunds still pending) and inserts a 'pending'
-- payment_refunds row. p_request_id (client-generated per click) becomes the row id, so a repeat of the same
-- request returns the same row instead of reserving twice. The caller then talks to the gateway with
-- 'refund:<id>' as idempotency key and settles the row.
create or replace function public.payment_refund_reserve(
  p_attempt_id uuid, p_request_id uuid, p_amount numeric, p_reason text, p_actor_id text, p_actor_label text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_attempt public.payment_attempts%rowtype;
  v_existing public.payment_refunds%rowtype;
  v_done numeric(14, 2);
  v_pending numeric(14, 2);
  v_remaining numeric(14, 2);
  v_amount numeric(14, 2);
  v_full boolean;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into v_attempt from public.payment_attempts where id = p_attempt_id for update;
  if not found then
    raise exception 'attempt_not_found' using errcode = 'P0002';
  end if;
  select * into v_existing from public.payment_refunds where id = p_request_id;
  if found then
    if v_existing.attempt_id <> p_attempt_id
       or (p_amount is not null and v_existing.amount <> round(p_amount, 2)) then
      raise exception 'request_id_conflict' using errcode = '22023';
    end if;
    return jsonb_build_object('id', v_existing.id, 'amount', v_existing.amount, 'status', v_existing.status,
      'full', coalesce((v_existing.raw ->> 'full')::boolean, false), 'duplicate', true);
  end if;
  if v_attempt.gateway <> 'mercadopago' then
    raise exception 'unsupported_gateway' using errcode = '22023';
  end if;
  if v_attempt.status not in ('approved', 'partially_refunded') then
    raise exception 'not_refundable' using errcode = '22023';
  end if;
  if v_attempt.provider_payment_id is null then
    raise exception 'no_payment_id' using errcode = '22023';
  end if;
  select coalesce(sum(amount) filter (where status = 'approved'), 0), coalesce(sum(amount) filter (where status = 'pending'), 0)
    into v_done, v_pending from public.payment_refunds where attempt_id = p_attempt_id;
  v_done := greatest(v_done, coalesce(v_attempt.refunded_amount, 0));
  v_remaining := v_attempt.amount - v_done - v_pending;
  if v_remaining <= 0 then
    raise exception 'not_refundable' using errcode = '22023';
  end if;
  v_amount := round(coalesce(p_amount, v_remaining), 2);
  if v_amount <= 0 or v_amount > v_remaining then
    raise exception 'amount_exceeds_remaining' using errcode = '22023';
  end if;
  v_full := v_done = 0 and v_pending = 0 and v_amount = v_attempt.amount;
  insert into public.payment_refunds (id, attempt_id, amount, status, reason, actor_id, actor_label, raw)
    values (p_request_id, p_attempt_id, v_amount, 'pending', left(p_reason, 500), p_actor_id, p_actor_label, jsonb_build_object('full', v_full));
  return jsonb_build_object('id', p_request_id, 'amount', v_amount, 'status', 'pending', 'full', v_full, 'duplicate', false);
end;
$$;

revoke all on function public.payment_refund_reserve(uuid, uuid, numeric, text, text, text) from public, anon, authenticated;
grant execute on function public.payment_refund_reserve(uuid, uuid, numeric, text, text, text) to service_role;

-- Account patch in one transaction: row lock, "cannot disable the default while another account is enabled in the
-- market", plain columns, settings merge and the default / mixed-cart moves. Keys absent from p_patch stay untouched.
create or replace function public.payment_patch_account(p_account_id uuid, p_patch jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.payment_gateway_accounts%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into v_row from public.payment_gateway_accounts where id = p_account_id for update;
  if not found then
    raise exception 'account_not_found' using errcode = 'P0002';
  end if;
  if (p_patch ->> 'enabled') = 'false' and v_row.is_default and exists (
    select 1 from public.payment_gateway_accounts
      where gateway = v_row.gateway and country_code = v_row.country_code and enabled and id <> p_account_id
  ) then
    raise exception 'default_must_move' using errcode = '22023';
  end if;
  if (p_patch ->> 'is_default') = 'true' and not v_row.is_default then
    update public.payment_gateway_accounts set is_default = false
      where gateway = v_row.gateway and country_code = v_row.country_code and is_default and id <> p_account_id;
  end if;
  if (p_patch ->> 'is_mixed_cart_account') = 'true' and not v_row.is_mixed_cart_account then
    update public.payment_gateway_accounts set is_mixed_cart_account = false
      where gateway = v_row.gateway and country_code = v_row.country_code and is_mixed_cart_account and id <> p_account_id;
  end if;
  update public.payment_gateway_accounts set
    enabled = case when p_patch ? 'enabled' then (p_patch ->> 'enabled')::boolean else enabled end,
    environment = case when p_patch ? 'environment' then p_patch ->> 'environment' else environment end,
    statement_descriptor = case when p_patch ? 'statement_descriptor' then p_patch ->> 'statement_descriptor' else statement_descriptor end,
    legal_entity_name = case when p_patch ? 'legal_entity_name' then p_patch ->> 'legal_entity_name' else legal_entity_name end,
    tax_id = case when p_patch ? 'tax_id' then p_patch ->> 'tax_id' else tax_id end,
    settings = case when p_patch ? 'settings' then coalesce(settings, '{}'::jsonb) || (p_patch -> 'settings') else settings end,
    is_default = case when (p_patch ->> 'is_default') = 'true' then true else is_default end,
    is_mixed_cart_account = case when (p_patch ->> 'is_mixed_cart_account') = 'true' then true else is_mixed_cart_account end
    where id = p_account_id;
end;
$$;

revoke all on function public.payment_patch_account(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.payment_patch_account(uuid, jsonb) to service_role;

commit;
