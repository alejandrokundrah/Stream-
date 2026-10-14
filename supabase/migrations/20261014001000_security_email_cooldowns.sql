create table if not exists public.security_email_rate_limits (
  user_id uuid not null references auth.users on delete cascade,
  event_type text not null check (
    event_type in (
      'sign_in',
      'sign_out',
      'profile_pin_created',
      'profile_pin_changed',
      'profile_pin_removed',
      'parental_pin_created',
      'parental_pin_changed',
      'parental_pin_removed'
    )
  ),
  sent_at timestamptz not null default now(),
  primary key (user_id, event_type)
);

alter table public.security_email_rate_limits enable row level security;

create or replace function public.claim_security_email_slot(
  p_user_id uuid,
  p_event_type text
)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with claimed as (
    insert into public.security_email_rate_limits (user_id, event_type, sent_at)
    values (p_user_id, p_event_type, now())
    on conflict (user_id, event_type) do update
      set sent_at = now()
      where public.security_email_rate_limits.sent_at <= now() - interval '10 minutes'
    returning user_id
  )
  select exists (select 1 from claimed);
$$;

revoke all on function public.claim_security_email_slot(uuid, text) from public, anon, authenticated;
grant execute on function public.claim_security_email_slot(uuid, text) to service_role;
