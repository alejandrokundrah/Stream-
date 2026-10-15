-- Devices signed in to an account, so the owner can see who is using it and remove a device.
-- Each browser/app generates a random device_id once and sends a heartbeat while it is open.
create table if not exists public.user_devices (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users on delete cascade,
  device_id    text not null check (char_length(device_id) between 8 and 64),
  name         text not null check (char_length(name) between 1 and 80),
  platform     text not null default '' check (char_length(platform) <= 40),
  watching     text check (watching is null or char_length(watching) <= 120),
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (user_id, device_id)
);

create index if not exists idx_user_devices_user_id on public.user_devices (user_id);

alter table public.user_devices enable row level security;

create policy "Users can view their devices"
  on public.user_devices for select using (auth.uid() = user_id);
create policy "Users can register their devices"
  on public.user_devices for insert with check (auth.uid() = user_id);
create policy "Users can update their devices"
  on public.user_devices for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users can remove their devices"
  on public.user_devices for delete using (auth.uid() = user_id);
