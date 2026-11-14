-- Allow the new "spectrum" theme value.
alter table profile_settings drop constraint if exists profile_settings_theme_check;
alter table profile_settings
  add constraint profile_settings_theme_check check (theme in ('dark','light','system','spectrum'));

alter table app_settings drop constraint if exists app_settings_theme_check;
alter table app_settings
  add constraint app_settings_theme_check check (theme in ('dark','light','system','spectrum'));
