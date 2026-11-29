-- =======================================================
-- Saylo App - Supabase Database Schema & Setup
-- Run this in your Supabase SQL Editor:
-- https://supabase.com/dashboard/project/_/sql
-- =======================================================

-- =======================================================
-- 1. USER REGISTRATION & AUTHENTICATION SCHEMA
-- =======================================================
-- In Supabase, account credentials (email, password hash, tokens)
-- are securely stored in the internal `auth.users` table.
-- The `public.profiles` table below mirrors public user information
-- and automatically links to `auth.users` on sign up.

create table if not exists public.profiles (
  id uuid references auth.users(id) on delete cascade primary key,
  email text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
  last_seen_at timestamp with time zone default timezone('utc'::text, now()),
  name text not null,
  handle text unique not null,
  avatar_url text,
  bio text,
  status text default 'Available',
  phone text,
  date_of_birth date,
  registration_method text not null default 'manual',
  constraint profiles_registration_method_check check (registration_method in ('google', 'apple', 'manual'))
);

-- Enable Row Level Security (RLS) on profiles
alter table public.profiles enable row level security;

-- Policies for profiles
create policy "Public profiles are viewable by everyone."
  on public.profiles for select
  using ( true );

create policy "Users can insert their own profile."
  on public.profiles for insert
  with check ( auth.uid() = id );

create policy "Users can update their own profile."
  on public.profiles for update
  using ( auth.uid() = id );

-- 2. REGISTRATION TRIGGER: Automatically creates public.profile on auth.signUp()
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
    email,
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
    new.email,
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
    email = excluded.email,
    handle = excluded.handle,
    registration_method = coalesce(public.profiles.registration_method, excluded.registration_method),
    updated_at = now();

  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 3. LOGIN TRIGGER: Updates last_seen_at on public.profiles whenever user signs in
create or replace function public.handle_user_login()
returns trigger as $$
begin
  update public.profiles
  set 
    last_seen_at = now(),
    updated_at = now()
  where id = new.id;
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_login on auth.users;
create trigger on_auth_user_login
  after update of last_sign_in_at on auth.users
  for each row execute procedure public.handle_user_login();

-- 4. HELPER FUNCTION: Check if handle is available during registration
create or replace function public.check_handle_available(desired_handle text)
returns boolean as $$
begin
  return not exists (
    select 1 from public.profiles
    where lower(handle) = lower(desired_handle)
  );
end;
$$ language plpgsql security definer;

-- 3. Create CHATS Table
create table if not exists public.chats (
  id uuid default gen_random_uuid() primary key,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
  is_group boolean default false,
  name text,
  created_by uuid references auth.users(id) on delete set null
);

alter table public.chats enable row level security;

-- 4. Create CHAT MEMBERS Table
create table if not exists public.chat_members (
  chat_id uuid references public.chats(id) on delete cascade,
  user_id references public.profiles(id) on delete cascade,
  joined_at timestamp with time zone default timezone('utc'::text, now()) not null,
  primary key (chat_id, user_id)
);

alter table public.chat_members enable row level security;

-- Helper function to check membership without RLS recursion
create or replace function public.is_chat_member(check_chat_id uuid, check_user_id uuid default auth.uid())
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select case
    when check_user_id is null then false
    else exists (
      select 1
      from public.chat_members
      where chat_id = check_chat_id
        and user_id = check_user_id
    )
  end;
$$;

grant execute on function public.is_chat_member(uuid, uuid) to authenticated, anon, service_role;

-- CHATS Policies
create policy "chats_select_policy"
  on public.chats for select
  using (
    auth.uid() is not null and (
      created_by = auth.uid() or public.is_chat_member(id, auth.uid())
    )
  );

create policy "chats_insert_policy"
  on public.chats for insert
  with check ( auth.uid() is not null );

create policy "chats_update_policy"
  on public.chats for update
  using (
    auth.uid() is not null and (
      created_by = auth.uid() or public.is_chat_member(id, auth.uid())
    )
  );

create policy "chats_delete_policy"
  on public.chats for delete
  using (
    auth.uid() is not null and (
      created_by = auth.uid() or public.is_chat_member(id, auth.uid())
    )
  );

-- CHAT MEMBERS Policies (Non-recursive)
create policy "chat_members_select_policy"
  on public.chat_members for select
  using (
    auth.uid() is not null and (
      user_id = auth.uid() or public.is_chat_member(chat_id, auth.uid())
    )
  );

create policy "chat_members_insert_policy"
  on public.chat_members for insert
  with check (
    auth.uid() is not null and (
      user_id = auth.uid()
      or public.is_chat_member(chat_id, auth.uid())
      or exists (
        select 1 from public.chats
        where id = chat_members.chat_id
          and (created_by = auth.uid() or created_by is null)
      )
    )
  );

create policy "chat_members_delete_policy"
  on public.chat_members for delete
  using (
    auth.uid() is not null and (
      user_id = auth.uid() or public.is_chat_member(chat_id, auth.uid())
    )
  );

-- 5. Create MESSAGES Table
create table if not exists public.messages (
  id uuid default gen_random_uuid() primary key,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  chat_id uuid references public.chats(id) on delete cascade not null,
  sender_id uuid references public.profiles(id) on delete cascade not null,
  content text not null,
  media_url text,
  is_read boolean default false
);

alter table public.messages enable row level security;

create policy "messages_select_policy"
  on public.messages for select
  using (
    auth.uid() is not null and public.is_chat_member(chat_id, auth.uid())
  );

create policy "messages_insert_policy"
  on public.messages for insert
  with check (
    auth.uid() is not null
    and auth.uid() = sender_id
    and public.is_chat_member(chat_id, auth.uid())
  );

create policy "messages_update_policy"
  on public.messages for update
  using (
    auth.uid() is not null and (
      auth.uid() = sender_id or public.is_chat_member(chat_id, auth.uid())
    )
  );

create policy "messages_delete_policy"
  on public.messages for delete
  using (
    auth.uid() is not null and auth.uid() = sender_id
  );

-- Helper to get or create a direct 1-on-1 chat
create or replace function public.get_or_create_direct_chat(recipient_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  existing_chat_id uuid;
  new_chat_id uuid;
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Not authenticated';
  end if;

  if recipient_id is null or recipient_id = current_user_id then
    raise exception 'Invalid recipient';
  end if;

  select cm1.chat_id into existing_chat_id
  from public.chat_members cm1
  join public.chat_members cm2 on cm1.chat_id = cm2.chat_id
  join public.chats c on c.id = cm1.chat_id
  where cm1.user_id = current_user_id
    and cm2.user_id = recipient_id
    and c.is_group = false
  limit 1;

  if existing_chat_id is not null then
    return existing_chat_id;
  end if;

  insert into public.chats (is_group, created_by)
  values (false, current_user_id)
  returning id into new_chat_id;

  insert into public.chat_members (chat_id, user_id)
  values 
    (new_chat_id, current_user_id),
    (new_chat_id, recipient_id);

  return new_chat_id;
end;
$$;

grant execute on function public.get_or_create_direct_chat(uuid) to authenticated;

-- 6. Create STORIES Table
create table if not exists public.stories (
  id uuid default gen_random_uuid() primary key,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  user_id uuid references public.profiles(id) on delete cascade not null,
  media_url text not null,
  media_type text default 'image' check (media_type in ('image', 'video')),
  caption text,
  expires_at timestamp with time zone not null
);

alter table public.stories enable row level security;

create policy "Stories are viewable by authenticated users"
  on public.stories for select
  using ( true );

create policy "Users can insert their own stories"
  on public.stories for insert
  with check ( auth.uid() = user_id );

create policy "Users can delete their own stories"
  on public.stories for delete
  using ( auth.uid() = user_id );

-- Enable Realtime for Messages
alter publication supabase_realtime add table public.messages;

-- 7. Storage Buckets Setup
insert into storage.buckets (id, name, public)
values 
  ('avatars', 'avatars', true),
  ('stories', 'stories', true),
  ('attachments', 'attachments', true)
on conflict (id) do nothing;

create policy "Avatar images are publicly accessible."
  on storage.objects for select
  using ( bucket_id = 'avatars' );

create policy "Anyone can upload an avatar."
  on storage.objects for insert
  with check ( bucket_id = 'avatars' );

create policy "Story media is publicly accessible."
  on storage.objects for select
  using ( bucket_id = 'stories' );

create policy "Authenticated users can upload stories."
  on storage.objects for insert
  with check ( bucket_id = 'stories' );
