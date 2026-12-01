-- Casdoor SSO for the admin CMS.
--
-- Casdoor proves that somebody owns an external identity; it does not prove
-- that the person may edit the website. Every first sign-in / link therefore
-- creates a review request and opens no Supabase session until a super admin
-- approves it in Admin -> Users.
--
-- All writes go through the service-role client (route handlers guarded by
-- requireSuperAdmin / the verified OIDC callback). Authenticated sessions may
-- only read their own Casdoor binding, which the session guard needs to honour
-- back-channel logouts. Idempotent: safe to run more than once.

begin;
set local lock_timeout = '5s';

-- Maps a Casdoor subject to the Supabase Auth user behind its CMS session.
create table if not exists public.cms_casdoor_sessions (
  sub text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  logout_at timestamptz,
  updated_at timestamptz not null default now()
);

-- One CMS user may link at most one Casdoor identity.
create unique index if not exists cms_casdoor_sessions_user_uniq
  on public.cms_casdoor_sessions (user_id);

alter table public.cms_casdoor_sessions enable row level security;

drop policy if exists "casdoor sessions readable by owner" on public.cms_casdoor_sessions;
create policy "casdoor sessions readable by owner"
  on public.cms_casdoor_sessions
  for select
  to authenticated
  using (user_id = auth.uid());

revoke all on public.cms_casdoor_sessions from anon, authenticated;
grant select on public.cms_casdoor_sessions to authenticated;

-- Review queue. Identity/profile columns are a snapshot of the verified OIDC
-- response (userinfo + get-account) at request time.
create table if not exists public.cms_casdoor_access_requests (
  id uuid primary key default gen_random_uuid(),
  sub text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  email text not null,
  display_name text not null default '',
  title text,
  country text,
  country_code text,
  location text,
  phone text,
  region text,
  company text,
  avatar text,
  casdoor_type text,
  casdoor_tags text[] not null default '{}',
  casdoor_roles text[] not null default '{}',
  organization text,
  intent text not null default 'login' check (intent in ('login', 'link')),
  -- True when a sign-in matched an admin account that existed before Casdoor
  -- (same email). Reviewers must confirm the person really owns that account.
  target_existing boolean not null default false,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'revoked')),
  review_note text,
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists cms_casdoor_requests_sub_status_idx
  on public.cms_casdoor_access_requests (sub, status, created_at desc);
create index if not exists cms_casdoor_requests_user_idx
  on public.cms_casdoor_access_requests (user_id, created_at desc);
create index if not exists cms_casdoor_requests_pending_idx
  on public.cms_casdoor_access_requests (status, created_at desc)
  where status = 'pending';

-- A rejected/approved/revoked request may be retried, but never two pending
-- requests for the same identity/target pair.
create unique index if not exists cms_casdoor_requests_pending_uniq
  on public.cms_casdoor_access_requests (sub, user_id)
  where status = 'pending';

-- No policies: only the service role reads or writes the review queue.
alter table public.cms_casdoor_access_requests enable row level security;
revoke all on public.cms_casdoor_access_requests from anon, authenticated;

-- Account details synced from Casdoor. Service-role writes bypass the
-- profile privilege guard; users keep editing name/title through /admin/profile.
alter table public.cms_user_profiles
  add column if not exists phone text,
  add column if not exists country_code text,
  add column if not exists company text,
  add column if not exists avatar_url text;

alter table public.cms_user_profiles
  drop constraint if exists cms_user_profiles_country_code_check;
alter table public.cms_user_profiles
  add constraint cms_user_profiles_country_code_check
  check (country_code is null or country_code ~ '^[A-Z]{2}$');

commit;
