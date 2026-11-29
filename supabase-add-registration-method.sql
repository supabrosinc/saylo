-- ==============================================================================
-- Migration: Add Registration Method (google, apple, manual) to public.profiles
-- Run this script in your Supabase SQL Editor:
-- https://supabase.com/dashboard/project/_/sql
-- ==============================================================================

-- Option A: Safe ALTER TABLE for existing databases (preserves all data)
alter table public.profiles
  add column if not exists registration_method text not null default 'manual';

alter table public.profiles
  drop constraint if exists profiles_registration_method_check;

alter table public.profiles
  add constraint profiles_registration_method_check
  check (registration_method in ('google', 'apple', 'manual'));

-- Update the handle_new_user trigger to record the method on signup
create or replace function public.handle_new_user()
returns trigger as $$
declare
  raw_handle text;
  detected_method text;
begin
  raw_handle := coalesce(new.raw_user_meta_data->>'handle', '@' || split_part(new.email, '@', 1));
  
  -- Ensure handle starts with '@'
  if not raw_handle like '@%' then
    raw_handle := '@' || raw_handle;
  end if;

  -- Determine registration method (google, apple, or manual)
  detected_method := case 
    when coalesce(new.raw_user_meta_data->>'registration_method', '') in ('google', 'apple', 'manual') 
      then new.raw_user_meta_data->>'registration_method'
    when new.raw_app_meta_data->>'provider' = 'google' then 'google'
    when new.raw_app_meta_data->>'provider' = 'apple' then 'apple'
    else 'manual'
  end;

  insert into public.profiles (
    id,
    name,
    handle,
    avatar_url,
    phone,
    status,
    last_seen_at,
    registration_method
  )
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    raw_handle,
    coalesce(new.raw_user_meta_data->>'avatar_url', null),
    coalesce(new.raw_user_meta_data->>'phone', new.phone),
    'Available',
    now(),
    detected_method
  )
  on conflict (id) do update set
    name = excluded.name,
    handle = excluded.handle,
    registration_method = coalesce(public.profiles.registration_method, excluded.registration_method),
    updated_at = now();

  return new;
end;
$$ language plpgsql security definer;

-- Drop and re-create trigger to ensure it uses the updated function
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ==============================================================================
-- Option B: Full CREATE TABLE statement (for fresh setups)
-- ==============================================================================
/*
create table public.profiles (
  id uuid not null,
  created_at timestamp with time zone not null default timezone ('utc'::text, now()),
  updated_at timestamp with time zone not null default timezone ('utc'::text, now()),
  name text not null,
  handle text not null,
  avatar_url text null,
  bio text null,
  status text null default 'Available'::text,
  phone text null,
  last_seen_at timestamp with time zone null default timezone ('utc'::text, now()),
  registration_method text not null default 'manual',
  constraint profiles_pkey primary key (id),
  constraint profiles_handle_key unique (handle),
  constraint profiles_registration_method_check check (registration_method in ('google', 'apple', 'manual')),
  constraint profiles_id_fkey foreign KEY (id) references auth.users (id) on delete CASCADE
) TABLESPACE pg_default;
*/
