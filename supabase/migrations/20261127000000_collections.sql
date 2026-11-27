-- Collections: lists a viewer builds from movies and series ("Horror", "Date night"…),
-- one row per collection per profile, synced across the person's devices.
create table if not exists public.collections (
  id            uuid primary key default gen_random_uuid(),
  profile_id    uuid not null references public.profiles on delete cascade,
  collection_id text not null,
  name          text not null check (char_length(name) between 1 and 60),
  items         jsonb not null default '[]'::jsonb,
  created_at_ms bigint not null,
  updated_at_ms bigint not null,
  unique (profile_id, collection_id)
);

create index if not exists idx_collections_profile on public.collections (profile_id);

alter table public.collections enable row level security;

create policy "Users can view their collections"
  on public.collections for select using (
    profile_id in (select id from public.profiles where profiles.user_id = auth.uid())
  );
create policy "Users can manage their collections"
  on public.collections for all using (
    profile_id in (select id from public.profiles where profiles.user_id = auth.uid())
  ) with check (
    profile_id in (select id from public.profiles where profiles.user_id = auth.uid())
  );
