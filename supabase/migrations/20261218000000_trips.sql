-- Packing for a trip: one row per trip, with its days kept together as JSON.
-- Shapes mirror tripSchema in packages/domain/src/schemas.ts.

create table public.trips (
  user_id uuid not null references auth.users (id) on delete cascade,
  id public.client_id not null,
  created_at timestamptz not null default now(),
  -- Set by the API, so the row and its answer always agree.
  updated_at timestamptz not null default now(),
  name text not null check (length(name) between 1 and 120),
  destination jsonb,
  note text not null default '' check (length(note) <= 500),
  max_shoes smallint not null check (max_shoes between 1 and 4),
  max_outerwear smallint not null check (max_outerwear between 0 and 3),
  include_laundry boolean not null default false,
  -- [{ date, formality, weather, garmentIds, note }]
  days jsonb not null,
  packed_ids text[] not null default '{}',
  missing text[] not null default '{}',
  primary key (user_id, id)
);

alter table public.trips enable row level security;
create policy own_rows on public.trips for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.trips from anon;
