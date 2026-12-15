-- Structured logistics data (unit / case / pallet dimensions, weights, HS code, origin)
-- for freight calculation. Per-SKU overrides live inside color_variants[].logistics.
-- cms_products_history uses to_jsonb(row), so the new column is tracked automatically.
-- Idempotent and safe for the Supabase SQL editor (no DO block). RLS unchanged.
alter table public.cms_products
  add column if not exists logistics jsonb not null default '{}'::jsonb;

alter table public.cms_products
  drop constraint if exists cms_products_logistics_is_object;

alter table public.cms_products
  add constraint cms_products_logistics_is_object
  check (jsonb_typeof(logistics) = 'object');
