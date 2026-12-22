-- Payments RPC smoke test. Leaves NO data: everything runs in one transaction that ends in ROLLBACK.
-- Safe on prod. Paste the whole file into the Supabase SQL editor (runs as postgres) and run it.
-- Needs migrations 2026121702, 2026121703, 2026121706 applied.
--
-- Flow: payment_create_attempt (reserves stock) -> payment_apply_event approved (commits stock, order paid)
--   -> stale pending event (no-op) -> payment_refund_reserve (full) -> payment_apply_event refunded
--   (order cancelled, stock returned). Any mismatch raises 'SMOKE FAIL: ...' (nothing is kept either way).
-- Success = the final result row says 'SMOKE OK' (and the Messages tab lists the NOTICE steps).
-- The RPCs are SECURITY DEFINER and only check auth.role() = 'service_role', so we fake the JWT claim
-- (transaction-local) instead of switching role; a superuser can execute them without the grant.

begin;

create function pg_temp.payments_smoke() returns text
language plpgsql
as $fn$
declare
  v_user uuid := gen_random_uuid();
  v_company uuid := gen_random_uuid();
  v_account uuid := gen_random_uuid();
  v_pid text := 'smoke-' || replace(gen_random_uuid()::text, '-', '');
  v_ref text := 'SMOKE-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  v_res jsonb;
  v_order uuid;
  v_attempt uuid;
  v_stock integer;
  v_status text;
  v_pstatus text;
  v_astatus text;
  v_amount numeric;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform set_config('request.jwt.claim.role', 'service_role', true);
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'SMOKE FAIL: could not impersonate service_role (auth.role()=%)', auth.role();
  end if;

  -- Throwaway fixtures (rolled back).
  insert into auth.users (id, aud, role, email) values (v_user, 'authenticated', 'authenticated', 'smoke-' || v_user || '@example.invalid');
  insert into public.customer_profiles (id, country_code, full_name) values (v_user, 'BR', 'Smoke Test');
  insert into public.customer_companies (id, legal_name, country_code, created_by) values (v_company, 'Smoke Co', 'BR', v_user);
  insert into public.company_members (company_id, user_id, role) values (v_company, v_user, 'owner');
  insert into public.payment_gateway_accounts (id, slug, gateway, country_code, currency, enabled, environment, secret_ref)
    values (v_account, 'smoke-' || substr(v_account::text, 1, 8), 'mercadopago', 'BR', 'BRL', true, 'test', 'SMOKE_TEST_REF');
  insert into public.cms_products (id, sku, brand_id, category_id, subcategory_id, status, stock_quantity, unlimited_stock)
    values (v_pid, v_pid, 'smoke', 'smoke', 'smoke', 'published', 10, false);

  -- 1. create attempt: 2 x 50.00 BRL, reserves 2 units.
  v_res := public.payment_create_attempt(jsonb_build_object(
    'user_id', v_user, 'company_id', v_company, 'account_id', v_account, 'reference', v_ref, 'currency', 'BRL',
    'amount', 100,
    'contact', jsonb_build_object('name', 'Smoke Test', 'email', 'smoke@example.invalid', 'phone', '+5511999999999'),
    'items', jsonb_build_array(jsonb_build_object(
      'sku', v_pid, 'name', 'Smoke item', 'quantity', 2, 'unit_price', 50, 'currency', 'BRL',
      'meta', jsonb_build_object('productId', v_pid)))));
  v_order := (v_res->>'order_id')::uuid;
  v_attempt := (v_res->>'attempt_id')::uuid;
  select stock_quantity into v_stock from public.cms_products where id = v_pid;
  if v_stock <> 8 then raise exception 'SMOKE FAIL: after create stock=% (want 8)', v_stock; end if;
  select status, payment_status into v_status, v_pstatus from public.customer_orders where id = v_order;
  if v_status <> 'awaiting_payment' or v_pstatus <> 'pending' then
    raise exception 'SMOKE FAIL: after create order=%/% (want awaiting_payment/pending)', v_status, v_pstatus;
  end if;
  raise notice 'ok 1 create_attempt: order %, stock 10 -> 8', v_ref;

  -- 2. approved: order paid, stock stays committed.
  v_res := public.payment_apply_event(jsonb_build_object(
    'attempt_id', v_attempt, 'status', 'approved', 'provider_payment_id', 'smoke-pay-1', 'provider_status', 'approved'));
  select status, payment_status into v_status, v_pstatus from public.customer_orders where id = v_order;
  select stock_quantity into v_stock from public.cms_products where id = v_pid;
  select stock_state into v_astatus from public.payment_attempts where id = v_attempt;
  if coalesce((v_res->>'applied')::boolean, false) is not true or v_status <> 'paid' or v_pstatus <> 'paid'
     or v_stock <> 8 or v_astatus <> 'committed' then
    raise exception 'SMOKE FAIL: after approved res=% order=%/% stock=% stock_state=%', v_res, v_status, v_pstatus, v_stock, v_astatus;
  end if;
  raise notice 'ok 2 approved: order paid, stock 8 committed';

  -- 3. stale pending event after approved: ignored, nothing moves.
  v_res := public.payment_apply_event(jsonb_build_object(
    'attempt_id', v_attempt, 'status', 'pending', 'provider_payment_id', 'smoke-pay-1'));
  select status, payment_status into v_status, v_pstatus from public.customer_orders where id = v_order;
  select stock_quantity into v_stock from public.cms_products where id = v_pid;
  if (v_res->>'applied')::boolean is not false or v_res->>'reason' <> 'stale' or v_status <> 'paid' or v_stock <> 8 then
    raise exception 'SMOKE FAIL: stale pending res=% order=% stock=%', v_res, v_status, v_stock;
  end if;
  -- Same status again is a no-op.
  v_res := public.payment_apply_event(jsonb_build_object('attempt_id', v_attempt, 'status', 'approved'));
  if (v_res->>'applied')::boolean is not false or v_res->>'reason' <> 'noop' then
    raise exception 'SMOKE FAIL: repeated approved res=%', v_res;
  end if;
  raise notice 'ok 3 stale pending ignored, repeated approved is noop';

  -- 4. full refund reservation (idempotent on request id).
  v_res := public.payment_refund_reserve(v_attempt, gen_random_uuid(), null, 'smoke', 'smoke', 'Smoke');
  if (v_res->>'full')::boolean is not true or (v_res->>'amount')::numeric <> 100 or v_res->>'status' <> 'pending'
     or (v_res->>'duplicate')::boolean is not false then
    raise exception 'SMOKE FAIL: refund_reserve res=%', v_res;
  end if;
  select sum(amount) into v_amount from public.payment_refunds where attempt_id = v_attempt;
  if v_amount <> 100 then raise exception 'SMOKE FAIL: refund rows sum=% (want 100)', v_amount; end if;
  begin
    perform public.payment_refund_reserve(v_attempt, gen_random_uuid(), null, 'smoke', 'smoke', 'Smoke');
    raise exception 'SMOKE FAIL: second full refund reservation was accepted';
  exception when sqlstate '22023' then
    null; -- not_refundable: the pending refund already covers the remainder
  end;
  raise notice 'ok 4 refund_reserve full: 100.00 pending, second reservation rejected';

  -- 5. gateway confirms the refund: order cancelled, stock returned.
  v_res := public.payment_apply_event(jsonb_build_object(
    'attempt_id', v_attempt, 'status', 'refunded', 'refunded_amount', 100, 'provider_payment_id', 'smoke-pay-1'));
  select status, payment_status into v_status, v_pstatus from public.customer_orders where id = v_order;
  select stock_quantity into v_stock from public.cms_products where id = v_pid;
  select stock_state into v_astatus from public.payment_attempts where id = v_attempt;
  if v_status <> 'cancelled' or v_pstatus <> 'refunded' or v_stock <> 10 or v_astatus <> 'returned' then
    raise exception 'SMOKE FAIL: after refunded order=%/% stock=% stock_state=%', v_status, v_pstatus, v_stock, v_astatus;
  end if;
  raise notice 'ok 5 refunded: order cancelled, stock back to 10';

  return 'SMOKE OK: create -> approved -> stale/noop -> refund_reserve -> refunded; all assertions passed (rolled back)';
end;
$fn$;

select pg_temp.payments_smoke() as result;

rollback;
