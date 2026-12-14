-- Structured logistics data (unit / case / pallet dimensions, weights, HS code, origin)
-- for freight calculation. Per-SKU overrides live inside color_variants[].logistics.
-- cms_products_history uses to_jsonb(row), so the new column is tracked automatically.
-- Idempotent. RLS unchanged.
begin;
set local lock_timeout = '5s';

alter table public.cms_products
  add column if not exists logistics jsonb not null default '{}'::jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'cms_products_logistics_is_object'
      and conrelid = 'public.cms_products'::regclass
  ) then
    alter table public.cms_products
      add constraint cms_products_logistics_is_object
      check (jsonb_typeof(logistics) = 'object');
  end if;
end $$;

commit;
