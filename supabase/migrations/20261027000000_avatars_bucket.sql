-- Public bucket for animated (GIF) profile pictures. Each person writes only to their own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 3145728, array['image/gif'])
on conflict (id) do update
  set public = true, file_size_limit = 3145728, allowed_mime_types = array['image/gif'];

drop policy if exists "Avatars are publicly readable" on storage.objects;
drop policy if exists "Users upload their own avatars" on storage.objects;
drop policy if exists "Users update their own avatars" on storage.objects;
drop policy if exists "Users delete their own avatars" on storage.objects;

create policy "Avatars are publicly readable"
  on storage.objects for select using (bucket_id = 'avatars');
create policy "Users upload their own avatars"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Users update their own avatars"
  on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Users delete their own avatars"
  on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
