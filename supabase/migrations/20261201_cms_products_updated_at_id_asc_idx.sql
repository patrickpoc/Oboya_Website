-- Keyset index for the CRM catalog export (GET /api/integrations/crm/products),
-- which pages by (updated_at asc, id asc).
-- The existing cms_products_updated_at_id_idx is (updated_at desc, id asc): read forwards it is
-- updated_at DESC, read backwards it is updated_at ASC but id DESC. Neither matches
-- ORDER BY updated_at ASC, id ASC, so this index makes the plan a plain index scan with LIMIT.
-- Updated_at itself is maintained by trg_touch_cms_products_updated_at (before update, every row),
-- which covers saveProduct upserts, bulk column updates, soft delete/restore and SQL editor edits,
-- so no trigger change is needed here.
-- Verify in staging: explain select id from cms_products order by updated_at, id limit 101;
--   expected: Index Scan using cms_products_updated_at_id_asc_idx.
begin;
set local lock_timeout = '5s';
create index if not exists cms_products_updated_at_id_asc_idx
  on public.cms_products (updated_at, id);
commit;
