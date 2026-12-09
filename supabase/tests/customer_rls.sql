-- Customer accounts RLS / identity / outbox checks.
-- Run against a TEST database (never production) after migrations 2026120901..06_*.sql:
--   psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/customer_rls.sql
-- Everything runs in one transaction and is rolled back. Any failed expectation raises.
-- The role the script runs as must be able to SET ROLE authenticated / service_role.

begin;

create or replace function pg_temp.as_user(p_uid uuid, p_role text default 'authenticated') returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', p_role)::text, true);
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('role', p_role, true);
end $$;

create or replace function pg_temp.expect_fail(p_sql text, p_label text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    return;
  end;
  raise exception 'EXPECTED FAILURE but succeeded: %', p_label;
end $$;

-- Fixtures (as the connecting superuser/postgres role)
insert into auth.users (id, email, email_confirmed_at, aud, role)
values
  ('00000000-0000-0000-0000-0000000000a1', 'cust-a@test.local', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'cust-b@test.local', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', 'viewer@test.local', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'staff@test.local', now(), 'authenticated', 'authenticated');

insert into public.customer_profiles (id, country_code, full_name) values
  ('00000000-0000-0000-0000-0000000000a1', 'BR', 'Customer A'),
  ('00000000-0000-0000-0000-0000000000a2', 'US', 'Customer B'),
  ('00000000-0000-0000-0000-0000000000a3', 'BR', 'Viewer A');
insert into public.cms_user_profiles (id, name, role, status)
values ('00000000-0000-0000-0000-0000000000b1', 'Staff', 'viewer', 'active');

insert into public.customer_companies (id, legal_name, country_code, created_by) values
  ('00000000-0000-0000-0000-00000000c0a1', 'Company A', 'BR', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-00000000c0b2', 'Company B', 'US', '00000000-0000-0000-0000-0000000000a2');
insert into public.company_members (company_id, user_id, role) values
  ('00000000-0000-0000-0000-00000000c0a1', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('00000000-0000-0000-0000-00000000c0a1', '00000000-0000-0000-0000-0000000000a3', 'viewer'),
  ('00000000-0000-0000-0000-00000000c0b2', '00000000-0000-0000-0000-0000000000a2', 'owner');

-- S2: authenticated cannot self-insert a CMS profile (policy dropped)
do $$
begin
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
  perform pg_temp.expect_fail(
    $q$insert into public.cms_user_profiles (id, name, role, status) values ('00000000-0000-0000-0000-0000000000a2','x','viewer','active')$q$,
    'customer inserting cms_user_profiles');
  reset role;
end $$;

-- S3: identity guard, both directions, even as the service role
do $$
begin
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000b1', 'service_role');
  perform pg_temp.expect_fail(
    $q$insert into public.customer_profiles (id, country_code) values ('00000000-0000-0000-0000-0000000000b1','BR')$q$,
    'staff id becoming customer');
  perform pg_temp.expect_fail(
    $q$insert into public.cms_user_profiles (id, name, role, status) values ('00000000-0000-0000-0000-0000000000a1','x','viewer','active')$q$,
    'customer id becoming staff');
  assert public.account_identity_for_email('staff@test.local') = 'staff';
  assert public.account_identity_for_email('CUST-A@test.local') = 'customer';
  assert public.account_identity_for_email('nobody@test.local') = 'none';
  reset role;
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
  perform pg_temp.expect_fail($q$select public.account_identity_for_email('staff@test.local')$q$,
    'authenticated calling account_identity_for_email');
  reset role;
end $$;

-- Isolation between companies + profile freeze
do $$
declare n int;
begin
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
  select count(*) into n from public.customer_companies; assert n = 1, 'A sees only own company';
  select count(*) into n from public.customer_profiles; assert n = 1, 'A sees only own profile';
  perform pg_temp.expect_fail($q$update public.customer_profiles set status = 'disabled'$q$, 'status freeze');
  perform pg_temp.expect_fail($q$update public.customer_profiles set country_code = 'US'$q$, 'country freeze');
  perform pg_temp.expect_fail($q$update public.customer_companies set status = 'blocked'$q$, 'company status freeze');
  perform pg_temp.expect_fail($q$update public.customer_companies set tax_id = '1', tax_id_type = 'other'$q$, 'client tax_id write');
  perform pg_temp.expect_fail($q$update public.customer_companies set registration = '{"a":"b"}'$q$, 'client registration write');
  perform pg_temp.expect_fail($q$update public.customer_companies set completed_at = now()$q$, 'client completed_at write');
  update public.customer_companies set trade_name = 'Trade A';  -- still allowed
  perform pg_temp.expect_fail($q$insert into public.customer_profiles (id, country_code) values (gen_random_uuid(),'BR')$q$, 'client insert profile');
  perform pg_temp.expect_fail($q$select token_hash from public.company_invites$q$, 'token_hash not readable');
  perform pg_temp.expect_fail($q$delete from public.customer_audit_log$q$, 'audit delete');
  reset role;
end $$;

-- Viewer cannot write addresses; buyer+ can; other company cannot
do $$
begin
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
  perform pg_temp.expect_fail(
    $q$insert into public.customer_addresses (company_id, line1, city, country_code) values ('00000000-0000-0000-0000-00000000c0a1','x','y','BR')$q$,
    'viewer address insert');
  reset role;
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
  perform pg_temp.expect_fail(
    $q$insert into public.customer_addresses (company_id, line1, city, country_code) values ('00000000-0000-0000-0000-00000000c0a1','x','y','BR')$q$,
    'cross-company address insert');
  reset role;
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
  insert into public.customer_addresses (company_id, line1, city, country_code, is_default_billing)
  values ('00000000-0000-0000-0000-00000000c0a1', 'Rua 1', 'SP', 'BR', true);
  reset role;
end $$;

-- Last owner protection
do $$
begin
  perform pg_temp.expect_fail(
    $q$delete from public.company_members where company_id = '00000000-0000-0000-0000-00000000c0b2'$q$,
    'last owner delete');
  perform pg_temp.expect_fail(
    $q$update public.company_members set role = 'viewer' where company_id = '00000000-0000-0000-0000-00000000c0b2'$q$,
    'last owner demote');
end $$;

-- Orders: create via service role RPC, isolation, no direct writes, state machine
do $$
declare
  res jsonb; oid uuid; n int;
begin
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
  perform pg_temp.expect_fail($q$select public.customer_create_order('{}'::jsonb)$q$, 'customer calling create_order');
  reset role;

  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000a1', 'service_role');
  res := public.customer_create_order(jsonb_build_object(
    'user_id', '00000000-0000-0000-0000-0000000000a1',
    'company_id', '00000000-0000-0000-0000-00000000c0a1',
    'reference', 'OBOYA-BR-9001',
    'items', jsonb_build_array(jsonb_build_object('sku', 'SKU-1', 'name', 'Plant', 'quantity', 5)),
    'contact', jsonb_build_object('name', 'A', 'email', 'cust-a@test.local'),
    'submission_data', jsonb_build_object('email', 'cust-a@test.local')));
  oid := (res->>'order_id')::uuid;
  perform pg_temp.expect_fail(
    format($q$select public.customer_create_order(jsonb_build_object('user_id','00000000-0000-0000-0000-0000000000a3','company_id','00000000-0000-0000-0000-00000000c0a1','reference','OBOYA-BR-9002','items',jsonb_build_array(jsonb_build_object('sku','S','quantity',1))))$q$),
    'viewer creating an order');
  reset role;

  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
  select count(*) into n from public.customer_orders; assert n = 0, 'B must not see A orders';
  select count(*) into n from public.customer_order_items; assert n = 0, 'B must not see A items';
  perform pg_temp.expect_fail(format($q$update public.customer_orders set status = 'accepted' where id = %L$q$, oid), 'B update A order');
  perform pg_temp.expect_fail(format($q$select public.customer_order_transition(%L, 'cancel')$q$, oid), 'B cancel A order');
  reset role;

  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
  perform pg_temp.expect_fail(format($q$update public.customer_orders set status = 'accepted' where id = %L$q$, oid), 'direct status update');
  perform pg_temp.expect_fail(
    format($q$insert into public.customer_order_messages (order_id, author_type, author_id, body) values (%L, 'customer', auth.uid(), 'hi')$q$, oid),
    'client message insert (service role only)');
  perform pg_temp.expect_fail(format($q$select public.customer_order_transition(%L, 'accept', '{"consent":"true"}')$q$, oid), 'accept before quoted');
  reset role;

  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000b1', 'service_role');
  perform public.customer_order_transition(oid, 'start_review', '{"actor_label":"Sales"}');
  perform public.customer_publish_quote_version(jsonb_build_object('order_id', oid, 'lines', '[]'::jsonb, 'validity_days', 10, 'actor_label', 'Sales'));
  assert (select status from public.cms_form_submissions where id = (res->>'submission_id')::uuid) = 'replied';
  assert (select crm_status_sync_status from public.customer_orders where id = oid) = 'pending';
  reset role;

  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
  perform pg_temp.expect_fail(format($q$select public.customer_order_transition(%L, 'accept', '{"consent":"true"}')$q$, oid), 'viewer accept');
  reset role;
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
  perform pg_temp.expect_fail(format($q$select public.customer_order_transition(%L, 'accept', '{}')$q$, oid), 'accept without consent');
  perform public.customer_order_transition(oid, 'accept', '{"consent":"true"}');
  assert (select status from public.customer_orders where id = oid) = 'accepted';
  reset role;
end $$;

-- Outbox: invisible and unwritable for authenticated; claim is service role only
do $$
begin
  insert into public.customer_email_outbox (to_email, template) values ('x@test.local', 'rfqReceived');
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
  perform pg_temp.expect_fail($q$select * from public.customer_email_outbox$q$, 'outbox select');
  perform pg_temp.expect_fail($q$insert into public.customer_email_outbox (to_email, template) values ('a@b.c','t')$q$, 'outbox insert');
  perform pg_temp.expect_fail($q$select * from public.email_outbox_claim_batch(5)$q$, 'outbox claim as authenticated');
  reset role;
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000b1', 'service_role');
  assert (select count(*) from public.email_outbox_claim_batch(5)) = 1;
  assert (select count(*) from public.email_outbox_claim_batch(5)) = 0;
  reset role;
end $$;

-- Staff-only tables are invisible to customers
do $$
begin
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
  perform pg_temp.expect_fail($q$select * from public.cms_customer_notes$q$, 'customer reads notes');
  perform pg_temp.expect_fail($q$select * from public.cms_saved_views$q$, 'customer reads views');
  reset role;
end $$;

-- Storage bucket is private
do $$
begin
  assert (select public from storage.buckets where id = 'customer-documents') = false;
end $$;

rollback;
