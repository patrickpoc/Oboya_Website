-- Shared fixed-window rate limiter for /api/account/auth/* and /api/cms/auth/* (replaces per-instance memory buckets).
-- Keys are opaque hashes built server-side (bucket + sha256 of IP/e-mail); no PII is stored.
-- RLS on with no policies: only the service role (which bypasses RLS) can touch the table or call the function.

create table if not exists public.auth_rate_limits (
  key text primary key,
  window_start timestamptz not null default now(),
  count integer not null default 0,
  constraint auth_rate_limits_key_len check (char_length(key) <= 200)
);

alter table public.auth_rate_limits enable row level security;
revoke all on table public.auth_rate_limits from anon, authenticated, public;

create index if not exists auth_rate_limits_window_idx on public.auth_rate_limits (window_start);

-- Atomically counts one hit for p_key in a fixed window of p_window_seconds; returns true while count <= p_max.
create or replace function public.bump_rate_limit(p_key text, p_window_seconds integer, p_max integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if p_key is null or char_length(p_key) > 200 or p_window_seconds <= 0 or p_max < 0 then
    return false;
  end if;

  insert into public.auth_rate_limits as r (key, window_start, count)
  values (p_key, now(), 1)
  on conflict (key) do update
    set window_start = case when r.window_start <= now() - make_interval(secs => p_window_seconds)
                            then now() else r.window_start end,
        count = case when r.window_start <= now() - make_interval(secs => p_window_seconds)
                     then 1 else r.count + 1 end
  returning count into v_count;

  -- Opportunistic cleanup of stale rows (cheap, bounded).
  if random() < 0.01 then
    delete from public.auth_rate_limits where window_start < now() - interval '1 day';
  end if;

  return v_count <= p_max;
end;
$$;

revoke all on function public.bump_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.bump_rate_limit(text, integer, integer) to service_role;
