-- ─────────────────────────────────────────────────────────────────────────────
-- STREAM+ Supabase Schema
-- ─────────────────────────────────────────────────────────────────────────────
-- Source of truth for authentication (Supabase Auth) and all persistent user data.
-- Replaces the previous IndexedDB + localStorage layer (src/lib/local-db.ts).
-- ─────────────────────────────────────────────────────────────────────────────

-- ============================================================================
-- 1. PROFILES  (one-to-many: auth.users → profiles)
-- ============================================================================
create table if not exists profiles (
  id              uuid    primary key default gen_random_uuid(),
  user_id         uuid    not null references auth.users on delete cascade,
  name            text    not null,
  avatar          text    not null default 'avatar-default',
  is_kids         boolean not null default false,
  group_watch     boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  last_active_at  timestamptz not null default now(),
  unique (user_id, name)
);

create index if not exists idx_profiles_user_id on profiles (user_id);

-- ============================================================================
-- 2. PROFILE SETTINGS  (one-to-one: profiles → profile_settings)
--    Maps to ProfileSettingsRecord in local-db.ts
-- ============================================================================
create table if not exists profile_settings (
  id                       uuid    primary key default gen_random_uuid(),
  profile_id               uuid    not null references profiles on delete cascade,
  -- playback
  autoplay_next_episode    boolean not null default true,
  autoplay_previews        boolean not null default false,
  skip_intro               boolean not null default true,
  skip_recap               boolean not null default false,
  video_quality            text    not null default 'auto' check (video_quality in ('auto','low','medium','high')),
  wifi_only_streaming      boolean not null default false,
  data_saver               boolean not null default false,
  playback_speed           numeric not null default 1,
  -- subtitles / audio
  subtitles                text    not null default 'auto' check (subtitles in ('off','auto','always')),
  subtitle_language        text    not null default 'English',
  audio_language           text    not null default 'English',
  subtitle_size            text    not null default 'M' check (subtitle_size in ('S','M','L','XL')),
  subtitle_color           text    not null default 'white' check (subtitle_color in ('white','yellow','cyan')),
  subtitle_background      text    not null default 'box' check (subtitle_background in ('none','box','shadow')),
  subtitle_edge            text    not null default 'outline' check (subtitle_edge in ('none','outline','raised')),
  audio_description        boolean not null default false,
  -- parental controls
  maturity_level           text    not null default 'adults' check (maturity_level in ('kids','teens','adults')),
  require_pin_to_switch    boolean not null default true,
  profile_locked           boolean not null default false,
  blocked_titles           text[]  not null default '{}',
  -- appearance
  theme                    text    not null default 'dark' check (theme in ('dark','light','system')),
  accent                   text    not null default 'red' check (accent in ('red','blue','purple','green','orange')),
  reduce_motion            boolean not null default false,
  grid_density             text    not null default 'comfortable' check (grid_density in ('comfortable','compact')),
  -- notifications
  notify_new_releases      boolean not null default true,
  notify_recommendations   boolean not null default true,
  notify_continue_watching boolean not null default true,
  -- downloads
  download_quality         text    not null default 'standard' check (download_quality in ('standard','high')),
  download_wifi_only       boolean not null default true,
  -- viewing
  hidden_continue_watching text[]  not null default '{}',
  mature_content           boolean not null default false,
  display_name             text    not null default '',
  updated_at               timestamptz not null default now()
);

create unique index if not exists idx_profile_settings_profile_id on profile_settings (profile_id);

-- ============================================================================
-- 3. WATCHLIST ITEMS  ("My List")
--    Maps to LocalMyListRecord in local-db.ts
-- ============================================================================
create table if not exists watchlist_items (
  id           uuid    primary key default gen_random_uuid(),
  profile_id   uuid    not null references profiles on delete cascade,
  content_id   text    not null,
  media_type   text    not null check (media_type in ('movie','tv')),
  title        text    not null,
  poster_path  text,
  added_at     timestamptz not null default now(),
  unique (profile_id, content_id, media_type)
);

create index if not exists idx_watchlist_profile_id on watchlist_items (profile_id);
create index if not exists idx_watchlist_content on watchlist_items (profile_id, content_id, media_type);

-- ============================================================================
-- 4. VIEWING HISTORY  (combined history + continue-watching)
--    Maps to LocalHistoryRecord in local-db.ts.
--    A progress of 0 means "started but not really watched."
--    Continue Watching = rows with progress >= 10.
-- ============================================================================
create table if not exists viewing_history (
  id                uuid    primary key default gen_random_uuid(),
  profile_id        uuid    not null references profiles on delete cascade,
  content_id        text    not null,
  media_type        text    not null check (media_type in ('movie','tv')),
  title             text    not null,
  poster_path       text,
  progress_seconds  integer not null default 0,
  duration_seconds  integer,
  last_watched_at   timestamptz not null default now(),
  season_number     integer,
  episode_number    integer,
  unique (profile_id, content_id, media_type)
);

create index if not exists idx_history_profile_id on viewing_history (profile_id);
create index if not exists idx_history_content on viewing_history (profile_id, content_id, media_type);
create index if not exists idx_history_last_watched on viewing_history (profile_id, last_watched_at desc);

-- ============================================================================
-- 5. LIVE FAVORITES  (favorited Live TV channels)
--    Maps to LiveFavoritesRecord in local-db.ts
-- ============================================================================
create table if not exists live_favorites (
  id               uuid    primary key default gen_random_uuid(),
  profile_id       uuid    not null references profiles on delete cascade,
  channel_id       text    not null,
  channel_name     text    not null,
  channel_logo     text,
  channel_url      text    not null,
  channel_categories text[] not null default '{}',
  channel_country  text,
  added_at         timestamptz not null default now(),
  unique (profile_id, channel_id)
);

create index if not exists idx_live_favorites_profile_id on live_favorites (profile_id);

-- ============================================================================
-- 6. APP SETTINGS  (user-level app preferences, not per-profile)
--    Maps to AppSettingsRecord in local-db.ts
-- ============================================================================
create table if not exists app_settings (
  id                 uuid    primary key default gen_random_uuid(),
  user_id            uuid    not null references auth.users on delete cascade,
  theme              text    not null default 'dark' check (theme in ('dark','light','system')),
  accent             text    not null default 'red' check (accent in ('red','blue','purple','green','orange')),
  storage_downloads  integer not null default 0,
  storage_cache      integer not null default 0,
  updated_at         timestamptz not null default now(),
  unique (user_id)
);

create index if not exists idx_app_settings_user_id on app_settings (user_id);

-- ============================================================================
-- 7. RECENT SEARCHES  (user-level search history)
--    Maps to recent-searches.ts
-- ============================================================================
create table if not exists recent_searches (
  id         uuid    primary key default gen_random_uuid(),
  user_id    uuid    not null references auth.users on delete cascade,
  query      text    not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_recent_searches_user_id on recent_searches (user_id);
create index if not exists idx_recent_searches_created_at on recent_searches (user_id, created_at desc);

-- ============================================================================
-- 8. PROFILE PINS  (per-profile PIN for parental lock)
--    Maps to profile-pin.ts. PIN is hashed client-side with SHA-256.
--    Stored server-side so it travels with the account.
-- ============================================================================
create table if not exists profile_pins (
  id            uuid    primary key default gen_random_uuid(),
  profile_id    uuid    not null references profiles on delete cascade,
  pin_hash      text    not null,
  attempts      integer not null default 0,
  locked_until  timestamptz,
  updated_at    timestamptz not null default now(),
  unique (profile_id)
);

create index if not exists idx_profile_pins_profile_id on profile_pins (profile_id);

-- ============================================================================
-- 9. ADULT PIN  (18+ access PIN, per user)
--    Maps to library.ts adult PIN. Hashed client-side with SHA-256.
-- ============================================================================
create table if not exists adult_pins (
  id            uuid    primary key default gen_random_uuid(),
  user_id       uuid    not null references auth.users on delete cascade,
  pin_hash      text    not null,
  updated_at    timestamptz not null default now(),
  unique (user_id)
);

create index if not exists idx_adult_pins_user_id on adult_pins (user_id);

-- ============================================================================
-- 10. NOTIFICATIONS  (user-level notifications)
--     Maps to library.ts Notification type
-- ============================================================================
create table if not exists notifications (
  id         uuid    primary key default gen_random_uuid(),
  user_id    uuid    not null references auth.users on delete cascade,
  type       text    not null,
  title      text    not null,
  message    text    not null,
  timestamp  timestamptz not null default now(),
  read       boolean not null default false,
  data       jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user_id on notifications (user_id);
create index if not exists idx_notifications_read on notifications (user_id, read);

-- ============================================================================
-- 11. USER BLOCK  (for sign-out / session revocation tracking)
--     Reserved for future use — tracks sign-out events.
-- ============================================================================

-- ============================================================================
-- ROW LEVEL SECURITY
-- ============================================================================
-- Every table below is restricted so a user can only read/write their own data.
-- auth.uid() returns the authenticated user's UUID from the JWT.

-- --- profiles ---------------------------------------------------------------
alter table profiles enable row level security;
create policy "Users can view their own profiles"
  on profiles for select using (auth.uid() = user_id);
create policy "Users can insert their own profiles"
  on profiles for insert with check (auth.uid() = user_id);
create policy "Users can update their own profiles"
  on profiles for update using (auth.uid() = user_id);
create policy "Users can delete their own profiles"
  on profiles for delete using (auth.uid() = user_id);

-- --- profile_settings -------------------------------------------------------
alter table profile_settings enable row level security;
create policy "Users can view their profile settings"
  on profile_settings for select using (
    profile_id in (select id from profiles where profiles.user_id = auth.uid())
  );
create policy "Users can manage their profile settings"
  on profile_settings for all using (
    profile_id in (select id from profiles where profiles.user_id = auth.uid())
  ) with check (
    profile_id in (select id from profiles where profiles.user_id = auth.uid())
  );

-- --- watchlist_items --------------------------------------------------------
alter table watchlist_items enable row level security;
create policy "Users can view their watchlist"
  on watchlist_items for select using (
    profile_id in (select id from profiles where profiles.user_id = auth.uid())
  );
create policy "Users can manage their watchlist"
  on watchlist_items for all using (
    profile_id in (select id from profiles where profiles.user_id = auth.uid())
  ) with check (
    profile_id in (select id from profiles where profiles.user_id = auth.uid())
  );

-- --- viewing_history --------------------------------------------------------
alter table viewing_history enable row level security;
create policy "Users can view their viewing history"
  on viewing_history for select using (
    profile_id in (select id from profiles where profiles.user_id = auth.uid())
  );
create policy "Users can manage their viewing history"
  on viewing_history for all using (
    profile_id in (select id from profiles where profiles.user_id = auth.uid())
  ) with check (
    profile_id in (select id from profiles where profiles.user_id = auth.uid())
  );

-- --- live_favorites ---------------------------------------------------------
alter table live_favorites enable row level security;
create policy "Users can view their live favorites"
  on live_favorites for select using (
    profile_id in (select id from profiles where profiles.user_id = auth.uid())
  );
create policy "Users can manage their live favorites"
  on live_favorites for all using (
    profile_id in (select id from profiles where profiles.user_id = auth.uid())
  ) with check (
    profile_id in (select id from profiles where profiles.user_id = auth.uid())
  );

-- --- app_settings -----------------------------------------------------------
alter table app_settings enable row level security;
create policy "Users can view their app settings"
  on app_settings for select using (auth.uid() = user_id);
create policy "Users can manage their app settings"
  on app_settings for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- --- recent_searches --------------------------------------------------------
alter table recent_searches enable row level security;
create policy "Users can view their recent searches"
  on recent_searches for select using (auth.uid() = user_id);
create policy "Users can manage their recent searches"
  on recent_searches for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- --- profile_pins -----------------------------------------------------------
alter table profile_pins enable row level security;
create policy "Users can view their profile pins"
  on profile_pins for select using (
    profile_id in (select id from profiles where profiles.user_id = auth.uid())
  );
create policy "Users can manage their profile pins"
  on profile_pins for all using (
    profile_id in (select id from profiles where profiles.user_id = auth.uid())
  ) with check (
    profile_id in (select id from profiles where profiles.user_id = auth.uid())
  );

-- --- adult_pins -------------------------------------------------------------
alter table adult_pins enable row level security;
create policy "Users can view their adult PIN"
  on adult_pins for select using (auth.uid() = user_id);
create policy "Users can manage their adult PIN"
  on adult_pins for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- --- notifications ----------------------------------------------------------
alter table notifications enable row level security;
create policy "Users can view their notifications"
  on notifications for select using (auth.uid() = user_id);
create policy "Users can manage their notifications"
  on notifications for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ============================================================================
-- FUNCTIONS & TRIGGERS
-- ============================================================================

-- Auto-create profile + default settings when a new auth user signs up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Insert the standard profile
  insert into public.profiles (user_id, name, avatar, is_kids, group_watch)
  values (
    new.id,
    'Standard',
    'avatar-default',
    false,
    false
  );

  -- Insert default profile settings for the new profile
  insert into public.profile_settings (profile_id)
  values ((select id from public.profiles where user_id = new.id));

  -- Insert default app settings
  insert into public.app_settings (user_id)
  values (new.id);

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- Auto-update updated_at columns
create or replace function public.update_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_updated_at
  before update on profiles
  for each row execute function public.update_updated_at();

create trigger profile_settings_updated_at
  before update on profile_settings
  for each row execute function public.update_updated_at();

create trigger app_settings_updated_at
  before update on app_settings
  for each row execute function public.update_updated_at();

create trigger profile_pins_updated_at
  before update on profile_pins
  for each row execute function public.update_updated_at();

create trigger adult_pins_updated_at
  before update on adult_pins
  for each row execute function public.update_updated_at();

-- ============================================================================
-- REALTIME: enable for tables that benefit from cross-device sync
-- ============================================================================
-- Uncomment the following lines to enable realtime on specific tables:
-- select realtime.add_column_to_publication('realtime', 'profiles');
-- select realtime.add_column_to_publication('realtime', 'watchlist_items');

-- ============================================================================
-- STORAGE BUCKETS (for future avatar/profile photo uploads)
-- ============================================================================
-- To create via SQL:
-- insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
-- values ('avatars', 'avatars', false, 5242880, ARRAY['image/jpeg','image/png','image/webp']);
