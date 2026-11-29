-- Ensure profile pictures have a public bucket and authenticated upload access.
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do update set public = true;

drop policy if exists "Saylo avatar public read" on storage.objects;
create policy "Saylo avatar public read"
  on storage.objects for select
  using (bucket_id = 'avatars');

drop policy if exists "Saylo avatar authenticated upload" on storage.objects;
create policy "Saylo avatar authenticated upload"
  on storage.objects for insert
  with check (bucket_id = 'avatars' and auth.uid() is not null);

drop policy if exists "Saylo avatar authenticated update" on storage.objects;
create policy "Saylo avatar authenticated update"
  on storage.objects for update
  using (bucket_id = 'avatars' and auth.uid() is not null)
  with check (bucket_id = 'avatars' and auth.uid() is not null);
