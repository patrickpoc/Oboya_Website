-- Customer accounts, part 5/6: admin saved views and internal customer notes.
-- Staff only (is_active_cms_user); customers have no policy, so no access. The admin API normally
-- uses the service role after cmsGuard; the policies are defense in depth.
-- Idempotent: safe to run more than once.

begin;
set local lock_timeout = '5s';

create table if not exists public.cms_saved_views (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  scope text not null check (scope in ('customers', 'orders')),
  name text not null check (char_length(name) between 1 and 80),
  filters jsonb not null default '{}'::jsonb,
  columns jsonb not null default '[]'::jsonb,
  sort text,
  shared boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists cms_saved_views_user_scope_idx on public.cms_saved_views (user_id, scope);
create index if not exists cms_saved_views_shared_idx on public.cms_saved_views (scope) where shared;

create table if not exists public.cms_customer_notes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.customer_companies(id) on delete cascade,
  author_id uuid references auth.users(id) on delete set null,
  author_label text,
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists cms_customer_notes_company_idx
  on public.cms_customer_notes (company_id, created_at desc);

drop trigger if exists trg_cms_saved_views_touch on public.cms_saved_views;
create trigger trg_cms_saved_views_touch before update on public.cms_saved_views
  for each row execute function public.customer_touch_updated_at();
drop trigger if exists trg_cms_customer_notes_touch on public.cms_customer_notes;
create trigger trg_cms_customer_notes_touch before update on public.cms_customer_notes
  for each row execute function public.customer_touch_updated_at();

do $$
declare
  t text;
begin
  foreach t in array array['cms_saved_views', 'cms_customer_notes']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end
$$;

drop policy if exists "Staff read own or shared views" on public.cms_saved_views;
create policy "Staff read own or shared views" on public.cms_saved_views
  for select to authenticated
  using (public.is_active_cms_user() and (user_id = auth.uid() or shared));
drop policy if exists "Staff insert own views" on public.cms_saved_views;
create policy "Staff insert own views" on public.cms_saved_views
  for insert to authenticated
  with check (public.is_active_cms_user() and user_id = auth.uid());
drop policy if exists "Staff update own views" on public.cms_saved_views;
create policy "Staff update own views" on public.cms_saved_views
  for update to authenticated
  using (public.is_active_cms_user() and user_id = auth.uid())
  with check (public.is_active_cms_user() and user_id = auth.uid());
drop policy if exists "Staff delete own views" on public.cms_saved_views;
create policy "Staff delete own views" on public.cms_saved_views
  for delete to authenticated
  using (public.is_active_cms_user() and user_id = auth.uid());

drop policy if exists "Staff read customer notes" on public.cms_customer_notes;
create policy "Staff read customer notes" on public.cms_customer_notes
  for select to authenticated using (public.is_active_cms_user());
drop policy if exists "Staff insert customer notes" on public.cms_customer_notes;
create policy "Staff insert customer notes" on public.cms_customer_notes
  for insert to authenticated
  with check (public.is_active_cms_user() and author_id = auth.uid());
drop policy if exists "Author or admin update customer notes" on public.cms_customer_notes;
create policy "Author or admin update customer notes" on public.cms_customer_notes
  for update to authenticated
  using (public.is_active_cms_user() and (author_id = auth.uid() or public.cms_has_role(array['super_admin', 'admin'])))
  with check (public.is_active_cms_user() and (author_id = auth.uid() or public.cms_has_role(array['super_admin', 'admin'])));
drop policy if exists "Author or admin delete customer notes" on public.cms_customer_notes;
create policy "Author or admin delete customer notes" on public.cms_customer_notes
  for delete to authenticated
  using (public.is_active_cms_user() and (author_id = auth.uid() or public.cms_has_role(array['super_admin', 'admin'])));

commit;
