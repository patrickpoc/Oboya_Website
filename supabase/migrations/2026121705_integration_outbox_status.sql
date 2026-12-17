-- Outbox: allow 'skipped' (CRM URL not configured) and the order.cancelled event.
-- Idempotent. No DO blocks.

begin;
set local lock_timeout = '5s';

alter table public.integration_outbox drop constraint if exists integration_outbox_status_check;
alter table public.integration_outbox add constraint integration_outbox_status_check
  check (status in ('pending', 'sent', 'failed', 'dead', 'skipped'));
alter table public.integration_outbox drop constraint if exists integration_outbox_event_check;
alter table public.integration_outbox add constraint integration_outbox_event_check
  check (event in ('order.created', 'order.paid', 'order.refunded', 'order.cancelled', 'order.status_changed'));

commit;
