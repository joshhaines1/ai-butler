-- Per-user request counters for the AI routes, so one account can't run up a model bill.
--
-- Fixed windows: one row per user, bucket and window start, incremented atomically with
-- INSERT ... ON CONFLICT DO UPDATE ... RETURNING. Kept in Postgres rather than in memory so the
-- limits hold across every API instance. Old windows are deleted as the API goes.

create table public.rate_limits (
  user_id uuid not null references auth.users (id) on delete cascade,
  bucket text not null check (length(bucket) between 1 and 60),
  window_start timestamptz not null,
  count integer not null check (count >= 0),
  primary key (user_id, bucket, window_start)
);

alter table public.rate_limits enable row level security;
create policy own_rows on public.rate_limits for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.rate_limits from anon;
