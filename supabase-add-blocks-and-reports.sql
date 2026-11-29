-- =======================================================
-- Saylo App - Blocked Users & User Reports Migration
-- Run this in your Supabase SQL Editor:
-- https://supabase.com/dashboard/project/dcxxrajvnrstufextseg/sql/new
-- =======================================================

-- 1. Create BLOCKED_USERS Table
create table if not exists public.blocked_users (
  id uuid default gen_random_uuid() primary key,
  blocker_id uuid references auth.users(id) on delete cascade not null,
  blocked_id uuid references public.profiles(id) on delete cascade not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  constraint blocked_users_unique_pair unique(blocker_id, blocked_id)
);

alter table public.blocked_users enable row level security;

-- Policies for blocked_users
drop policy if exists "Users can view their blocked users" on public.blocked_users;
create policy "Users can view their blocked users"
  on public.blocked_users for select
  using ( auth.uid() is not null and auth.uid() = blocker_id );

drop policy if exists "Users can block other users" on public.blocked_users;
create policy "Users can block other users"
  on public.blocked_users for insert
  with check ( auth.uid() is not null and auth.uid() = blocker_id );

drop policy if exists "Users can unblock users" on public.blocked_users;
create policy "Users can unblock users"
  on public.blocked_users for delete
  using ( auth.uid() is not null and auth.uid() = blocker_id );

-- 2. Create REPORTS Table
create table if not exists public.reports (
  id uuid default gen_random_uuid() primary key,
  reporter_id uuid references auth.users(id) on delete cascade not null,
  reported_id uuid references public.profiles(id) on delete cascade not null,
  reason text not null,
  details text,
  status text not null default 'pending',
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

alter table public.reports enable row level security;

-- Policies for reports
drop policy if exists "Users can insert reports" on public.reports;
create policy "Users can insert reports"
  on public.reports for insert
  with check ( auth.uid() is not null and auth.uid() = reporter_id );

drop policy if exists "Users can view reports they submitted" on public.reports;
create policy "Users can view reports they submitted"
  on public.reports for select
  using ( auth.uid() is not null and auth.uid() = reporter_id );

-- 3. Create AVATARS Storage Bucket if not exists
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do update set public = true;

-- Storage policies for avatars
drop policy if exists "Public avatar access" on storage.objects;
create policy "Public avatar access"
  on storage.objects for select
  using ( bucket_id = 'avatars' );

drop policy if exists "Authenticated users can upload avatars" on storage.objects;
create policy "Authenticated users can upload avatars"
  on storage.objects for insert
  with check ( bucket_id = 'avatars' and auth.uid() is not null );

drop policy if exists "Users can update their avatars" on storage.objects;
create policy "Users can update their avatars"
  on storage.objects for update
  using ( bucket_id = 'avatars' and auth.uid() is not null );

 

