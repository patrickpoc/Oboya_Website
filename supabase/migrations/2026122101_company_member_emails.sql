-- Batch lookup of auth e-mails for company members (replaces N+1 auth.admin.getUserById in the admin CMS).
-- service_role only. Plain statements, safe to paste in the Supabase SQL editor.

create or replace function public.company_member_emails(p_company_id uuid)
returns table (user_id uuid, email text)
language sql
stable
security definer
set search_path = public
as $$
  select m.user_id, u.email::text
  from public.company_members m
  join auth.users u on u.id = m.user_id
  where m.company_id = p_company_id
  limit 200;
$$;

revoke all on function public.company_member_emails(uuid) from public;
revoke all on function public.company_member_emails(uuid) from anon;
revoke all on function public.company_member_emails(uuid) from authenticated;
grant execute on function public.company_member_emails(uuid) to service_role;
