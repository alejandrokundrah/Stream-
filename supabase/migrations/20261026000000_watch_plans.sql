-- Watch calendar: one plan per profile per series, synced across the person's devices.
create table if not exists public.watch_plans (
  id            uuid primary key default gen_random_uuid(),
  profile_id    uuid not null references public.profiles on delete cascade,
  plan_id       text not null,
  media_id      text not null,
  title         text not null,
  poster_path   text,
  start_date    date not null,
  days          integer[] not null,
  per_day       integer not null check (per_day between 1 and 50),
  episodes      jsonb not null,
  done          text[] not null default '{}',
  created_at_ms bigint not null,
  updated_at_ms bigint not null,
  unique (profile_id, media_id)
);

create index if not exists idx_watch_plans_profile on public.watch_plans (profile_id);

alter table public.watch_plans enable row level security;

create policy "Users can view their watch plans"
  on public.watch_plans for select using (
    profile_id in (select id from public.profiles where profiles.user_id = auth.uid())
  );
create policy "Users can manage their watch plans"
  on public.watch_plans for all using (
    profile_id in (select id from public.profiles where profiles.user_id = auth.uid())
  ) with check (
    profile_id in (select id from public.profiles where profiles.user_id = auth.uid())
  );
