-- AI Butler: initial schema.
--
-- Shapes mirror packages/domain/src/schemas.ts, which stays the source of truth. Vocabulary
-- fields (category, pattern, seasons and so on) are plain text here and validated by those Zod
-- schemas in the API, so the vocabulary lives in one place.
--
-- Every row belongs to one auth user. IDs come from the client and from imports, so they are
-- unique per user rather than globally: two people importing the same export never collide.
--
-- The API reaches these tables through a direct connection, switching to the `authenticated`
-- role with the caller's claims inside each transaction, so the RLS policies below apply to the
-- API as well as to anything that talks to Postgres directly.

-- Shared constraint for client-supplied IDs, matching `id` in schemas.ts.
create domain public.client_id as text check (length(value) between 1 and 200);

create function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Profiles ----------------------------------------------------------------------------------

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '' check (length(name) <= 60),
  address_as text not null default '' check (length(address_as) <= 60),
  style text not null default '' check (length(style) <= 1000),
  sizes jsonb not null default '{"top": "", "bottom": "", "shoe": ""}',
  fit text,
  liked_colors text[] not null default '{}',
  avoided_colors text[] not null default '{}',
  temperature_tendency text not null default 'neutral',
  home jsonb,
  units text not null default 'C' check (units in ('C', 'F')),
  onboarded boolean not null default false,
  -- Null until the user edits something (the domain's empty string), so an import can fill in a
  -- skipped profile. Set by the API, not a trigger, because skipping onboarding isn't an edit.
  updated_at timestamptz
);

-- Images ------------------------------------------------------------------------------------

-- One row per stored photo. The bytes live in the private `garment-images` bucket at
-- {user_id}/{id}/full.jpg and {user_id}/{id}/thumb.jpg.
create table public.images (
  user_id uuid not null references auth.users (id) on delete cascade,
  id public.client_id not null,
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- Garments and drafts -----------------------------------------------------------------------

create table public.garments (
  user_id uuid not null references auth.users (id) on delete cascade,
  id public.client_id not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  name text not null default '' check (length(name) <= 120),
  description text not null default '' check (length(description) <= 2000),
  category text not null,
  subcategory text,
  -- [{ family, hex, source }], most prominent first.
  colors jsonb not null default '[]',
  pattern text,
  materials text[] not null default '{}',
  brand text not null default '' check (length(brand) <= 80),
  size text not null default '' check (length(size) <= 40),
  fit text,
  formality smallint not null default 3 check (formality between 1 and 5),
  warmth smallint not null default 3 check (warmth between 1 and 5),
  water_resistant boolean not null default false,
  seasons text[] not null default '{}',
  occasions text[] not null default '{}',
  tags text[] not null default '{}',

  -- Only the level is stored. The weight is derived from it with preferenceOf.
  preference_level text not null default 'normal'
    check (preference_level in ('never', 'rarely', 'normal', 'often', 'favorite')),
  pinned boolean not null default false,
  status text not null default 'available' check (status in ('available', 'laundry', 'stored')),
  image_id public.client_id not null,
  -- { [detailKey]: 'user' | 'ai' | 'photo' }. Merged key by key, never replaced.
  field_source jsonb not null default '{}',
  is_sample boolean not null default false,

  primary key (user_id, id),
  foreign key (user_id, image_id) references public.images (user_id, id)
);

create trigger garments_updated_at before update on public.garments
  for each row execute function public.set_updated_at();

create index garments_user_created on public.garments (user_id, created_at desc);
-- The butler's eligibility filter: status = 'available' and level <> 'never'.
create index garments_eligible on public.garments (user_id, category)
  where status = 'available' and preference_level <> 'never';
create index garments_seasons on public.garments using gin (seasons);
create index garments_occasions on public.garments using gin (occasions);
create index garments_materials on public.garments using gin (materials);
create index garments_tags on public.garments using gin (tags);

-- A photo awaiting tags. It keeps its id when committed, becoming a garment.
create table public.drafts (
  user_id uuid not null references auth.users (id) on delete cascade,
  id public.client_id not null,
  created_at timestamptz not null default now(),

  name text not null default '' check (length(name) <= 120),
  description text not null default '' check (length(description) <= 2000),
  category text,
  subcategory text,
  colors jsonb not null default '[]',
  pattern text,
  materials text[] not null default '{}',
  brand text not null default '' check (length(brand) <= 80),
  size text not null default '' check (length(size) <= 40),
  fit text,
  formality smallint not null default 3 check (formality between 1 and 5),
  warmth smallint not null default 3 check (warmth between 1 and 5),
  water_resistant boolean not null default false,
  seasons text[] not null default '{}',
  occasions text[] not null default '{}',
  tags text[] not null default '{}',

  preference_level text not null default 'normal'
    check (preference_level in ('never', 'rarely', 'normal', 'often', 'favorite')),
  pinned boolean not null default false,
  image_id public.client_id not null,
  field_source jsonb not null default '{}',
  -- { status, requestId, hint }. Only the answer to the latest requestId is applied.
  analysis jsonb not null default '{"status": "idle", "requestId": "", "hint": ""}',

  primary key (user_id, id),
  foreign key (user_id, image_id) references public.images (user_id, id)
);

create index drafts_user_created on public.drafts (user_id, created_at);

-- History -----------------------------------------------------------------------------------

-- Wear counts are never stored: they are derived from these rows so undo stays correct.
-- worn_at may be in the future, meaning planned.
create table public.wear_events (
  user_id uuid not null references auth.users (id) on delete cascade,
  id public.client_id not null,
  created_at timestamptz not null default now(),
  garment_ids text[] not null check (cardinality(garment_ids) >= 1),
  worn_at timestamptz not null,
  context jsonb,
  -- What this event changed, so undo can put it back.
  cleared_pin_ids text[] not null default '{}',
  laundered_ids text[] not null default '{}',
  primary key (user_id, id)
);

create index wear_events_user_worn on public.wear_events (user_id, worn_at desc);
create index wear_events_garments on public.wear_events using gin (garment_ids);

create table public.saved_looks (
  user_id uuid not null references auth.users (id) on delete cascade,
  id public.client_id not null,
  created_at timestamptz not null default now(),
  garment_ids text[] not null check (cardinality(garment_ids) >= 1),
  name text not null check (length(name) between 1 and 120),
  primary key (user_id, id)
);

-- Rejected combinations.
create table public.feedback (
  user_id uuid not null references auth.users (id) on delete cascade,
  id public.client_id not null,
  created_at timestamptz not null default now(),
  garment_ids text[] not null check (cardinality(garment_ids) >= 1),
  verdict text not null check (verdict in ('rejected')),
  reason text not null default '' check (length(reason) <= 500),
  context jsonb not null,
  primary key (user_id, id)
);

-- Row-level security ------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['profiles', 'images', 'garments', 'drafts', 'wear_events', 'saved_looks', 'feedback']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy own_rows on public.%I for all to authenticated
         using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      t
    );
  end loop;
end;
$$;

-- The browser never reads these tables through PostgREST; everything goes through the API.
revoke all on all tables in schema public from anon;

-- Photo storage -----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('garment-images', 'garment-images', false, 10485760, array['image/jpeg']);

-- Owners may read and write only under their own folder. The API also checks the path.
create policy garment_images_own_folder on storage.objects for all to authenticated
  using (bucket_id = 'garment-images' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'garment-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
