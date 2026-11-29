-- ====================================================================
-- Saylo App - INCREMENTAL AUTH & REGISTRATION PATCH
-- Run this in your Supabase SQL Editor:
-- https://supabase.com/dashboard/project/_/sql
--
-- This script ONLY adds what was NOT in the initial setup:
-- 1. Adds 'last_seen_at' column to profiles (if not already present)
-- 2. Configures auto-profile trigger on user registration (sign-up)
-- 3. Configures last_seen_at trigger on user login (sign-in)
-- 4. Grants proper permissions so auth triggers can write to profiles
-- 5. Backfills any already-registered auth users into public.profiles
-- ====================================================================

-- 1. Ensure 'last_seen_at' column exists on public.profiles
do $$
begin
  if not exists (
    select 1 from information_schema.columns 
    where table_schema = 'public' 
    and table_name = 'profiles' 
    and column_name = 'last_seen_at'
  ) then
    alter table public.profiles add column last_seen_at timestamp with time zone default timezone('utc'::text, now());
  end if;
end $$;

-- 1b. Store date of birth collected during manual Saylo registration
alter table public.profiles add column if not exists date_of_birth date;

-- 1c. Store and backfill the auth email on each profile
alter table public.profiles add column if not exists email text;
update public.profiles p
set email = u.email
from auth.users u
where u.id = p.id and (p.email is null or p.email = '');
create unique index if not exists profiles_email_key on public.profiles (email) where email is not null;

-- 2. Grant permissions so Supabase Auth can write to public.profiles
grant usage on schema public to supabase_auth_admin, anon, authenticated, service_role;
grant all on table public.profiles to supabase_auth_admin, service_role;
grant select, insert, update on public.profiles to anon, authenticated;

-- 3. Registration Trigger: Automatically creates public.profiles row when a user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  user_name text;
  user_handle text;
begin
  user_name := coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1));
  user_handle := coalesce(new.raw_user_meta_data->>'handle', '@' || split_part(new.email, '@', 1));

  if not user_handle like '@%' then
    user_handle := '@' || user_handle;
  end if;

  insert into public.profiles (
    id,
    email,
    name,
    handle,
    avatar_url,
    phone,
    status,
    last_seen_at,
    created_at,
    updated_at
  )
  values (
    new.id,
    new.email,
    user_name,
    user_handle,
    new.raw_user_meta_data->>'avatar_url',
    coalesce(new.raw_user_meta_data->>'phone', new.phone),
    'Available',
    now(),
    now(),
    now()
  )
  on conflict (id) do update set
    email = coalesce(excluded.email, profiles.email),
    name = coalesce(excluded.name, profiles.name),
    handle = coalesce(excluded.handle, profiles.handle),
    updated_at = now();

  return new;
exception
  when others then
    -- Fail-safe so sign up is never blocked
    raise log 'Error in handle_new_user trigger: %', SQLERRM;
    return new;
end;
$$;

-- Drop and recreate trigger to ensure it's active
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 4. Login Trigger: Updates last_seen_at whenever a user logs in
create or replace function public.handle_user_login()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  update public.profiles
  set 
    last_seen_at = now(),
    updated_at = now()
  where id = new.id;
  return new;
exception
  when others then
    return new;
end;
$$;

drop trigger if exists on_auth_user_login on auth.users;
create trigger on_auth_user_login
  after update of last_sign_in_at on auth.users
  for each row execute procedure public.handle_user_login();

-- 5. Helper Function: Check if username/handle is available
create or replace function public.check_handle_available(desired_handle text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  return not exists (
    select 1 from public.profiles
    where lower(handle) = lower(desired_handle)
  );
end;
$$;

-- 6. Backfill existing registered users who were missing from public.profiles
insert into public.profiles (id, name, handle, status, last_seen_at, created_at, updated_at)
select 
  id,
  coalesce(raw_user_meta_data->>'name', split_part(email, '@', 1), 'Saylo User'),
  coalesce(
    case 
      when raw_user_meta_data->>'handle' like '@%' then raw_user_meta_data->>'handle'
      when raw_user_meta_data->>'handle' is not null then '@' || (raw_user_meta_data->>'handle')
      else '@' || split_part(email, '@', 1)
    end, 
    '@user_' || substr(id::text, 1, 6)
  ),
  'Available',
  now(),
  now(),
  now()
from auth.users
on conflict (id) do nothing;
