-- Add-ons: the Stremio-style add-ons a viewer installed, kept on their account so they follow
-- them to every device. One row per account; `addons` is the list, `removed` remembers add-ons the
-- viewer deleted (so another device does not bring them back).
create table if not exists public.user_addons (
  user_id       uuid primary key references auth.users on delete cascade,
  addons        jsonb not null default '[]'::jsonb,
  removed       jsonb not null default '{}'::jsonb,
  updated_at_ms bigint not null default 0
);

alter table public.user_addons enable row level security;

create policy "Users can view their add-ons"
  on public.user_addons for select using (user_id = auth.uid());
create policy "Users can manage their add-ons"
  on public.user_addons for all using (user_id = auth.uid()) with check (user_id = auth.uid());
