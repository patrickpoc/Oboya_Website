-- Multi category/subcategory, videos and related-products filters for cms_products.
-- category_id / subcategory_id stay as the "primary" (= first item of the arrays).
-- cms_products_history uses to_jsonb(row), so new columns are tracked automatically.
-- Idempotent. RLS unchanged.
begin;
set local lock_timeout = '5s';

alter table public.cms_products
  add column if not exists category_ids text[] not null default '{}',
  add column if not exists subcategory_ids text[] not null default '{}',
  add column if not exists videos jsonb not null default '[]'::jsonb,
  add column if not exists related_filters jsonb,
  add column if not exists default_swatch_label text not null default '';

-- Backfill must not bump updated_at nor write history rows.
alter table public.cms_products disable trigger trg_touch_cms_products_updated_at;
alter table public.cms_products disable trigger cms_products_history_update;

update public.cms_products
set category_ids = array[category_id]
where category_ids = '{}' and coalesce(category_id, '') <> '';

update public.cms_products
set subcategory_ids = array[subcategory_id]
where subcategory_ids = '{}' and coalesce(subcategory_id, '') <> '';

alter table public.cms_products enable trigger cms_products_history_update;
alter table public.cms_products enable trigger trg_touch_cms_products_updated_at;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'cms_products_videos_is_array' and conrelid = 'public.cms_products'::regclass
  ) then
    alter table public.cms_products
      add constraint cms_products_videos_is_array check (jsonb_typeof(videos) = 'array');
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'cms_products_default_swatch_label_len' and conrelid = 'public.cms_products'::regclass
  ) then
    alter table public.cms_products
      add constraint cms_products_default_swatch_label_len check (char_length(default_swatch_label) <= 2);
  end if;
end $$;

drop index if exists public.cms_products_category_ids_gin_idx;
drop index if exists public.cms_products_subcategory_ids_gin_idx;

commit;
