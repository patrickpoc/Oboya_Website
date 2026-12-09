-- Customer accounts, part 4/6: private bucket for quote PDFs.
-- Object path convention: company/{company_id}/orders/{order_id}/{file}.pdf. Only members of that
-- company can read (the API issues 60 s signed URLs after its own membership check). There are no
-- insert/update/delete policies: uploads and removals use the service role.
-- Idempotent: safe to run more than once.

begin;
set local lock_timeout = '5s';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('customer-documents', 'customer-documents', false, 10485760, array['application/pdf'])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Members read customer-documents" on storage.objects;
create policy "Members read customer-documents"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'customer-documents'
    and (storage.foldername(name))[1] = 'company'
    and (storage.foldername(name))[2] in (select c::text from public.customer_company_ids() c)
  );

commit;
