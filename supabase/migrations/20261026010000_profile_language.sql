-- Interface and content language were added to the app's ProfileSettings type
-- but never to the table, so saving a language failed with "column does not exist".
alter table public.profile_settings
  add column if not exists interface_language text not null default 'English'
    check (interface_language in ('English','French','Spanish','Portuguese')),
  add column if not exists content_language text not null default 'English';
