-- Customer accounts, part 3/6: staff and customer identities never overlap.
--
-- 1. Drops the "Users insert own profile" policy on cms_user_profiles: any authenticated user
--    (including a customer created by OTP) could otherwise create an active viewer CMS profile.
--    Staff profiles are created only through the service role (users.server.ts, casdoor.server.ts,
--    scripts/create-admin-user.mjs).
-- 2. account_identity_guard triggers (both directions, BEFORE INSERT). They are plain triggers that
--    also fire for the service role, unlike cms_protect_profile_columns which bypasses it.
--    SECURITY DEFINER so the cross-table lookup is not hidden by RLS. An advisory lock per user id
--    serializes concurrent inserts into the two tables.
-- 3. account_identity_for_email(p_email): 'customer' | 'staff' | 'none', service role only.
-- Idempotent: safe to run more than once.

begin;
set local lock_timeout = '5s';

drop policy if exists "Users insert own profile" on public.cms_user_profiles;

create or replace function public.account_identity_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('account_identity:' || new.id::text, 0));
  if tg_table_name = 'cms_user_profiles' then
    if exists (select 1 from public.customer_profiles where id = new.id) then
      raise exception 'account_type_conflict' using errcode = 'P0001', hint = 'customer';
    end if;
  elsif tg_table_name = 'customer_profiles' then
    if exists (select 1 from public.cms_user_profiles where id = new.id) then
      raise exception 'account_type_conflict' using errcode = 'P0001', hint = 'staff';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_account_identity_guard on public.cms_user_profiles;
create trigger trg_account_identity_guard
  before insert on public.cms_user_profiles
  for each row execute function public.account_identity_guard();

drop trigger if exists trg_account_identity_guard on public.customer_profiles;
create trigger trg_account_identity_guard
  before insert on public.customer_profiles
  for each row execute function public.account_identity_guard();

create or replace function public.account_identity_for_email(p_email text)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select id into v_id from auth.users where lower(email) = lower(trim(p_email)) limit 1;
  if v_id is null then
    return 'none';
  end if;
  if exists (select 1 from public.cms_user_profiles where id = v_id) then
    return 'staff';
  end if;
  if exists (select 1 from public.customer_profiles where id = v_id) then
    return 'customer';
  end if;
  return 'none';
end;
$$;

revoke all on function public.account_identity_guard() from public, anon, authenticated;
revoke all on function public.account_identity_for_email(text) from public, anon, authenticated;
grant execute on function public.account_identity_for_email(text) to service_role;

commit;
