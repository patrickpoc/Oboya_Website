-- Grant the new `payments` CMS module (gateways, SKU routes, refunds, exports).
-- super_admin and admin: full. Every other role: none. Idempotent.

update public.cms_documents
set data = jsonb_set(
      jsonb_set(
        data,
        '{matrix,super_admin,payments}',
        '"full"'::jsonb,
        true
      ),
      '{matrix,admin,payments}',
      '"full"'::jsonb,
      true
    ),
    updated_at = now()
where id = 'cms-access-control'
  and data->'matrix' ? 'super_admin'
  and data->'matrix' ? 'admin';
