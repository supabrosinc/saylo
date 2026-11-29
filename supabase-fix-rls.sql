-- ====================================================================
-- Saylo App - FIX RLS INFINITE RECURSION (42P17) & CHAT PERMISSIONS
-- Run this in your Supabase SQL Editor:
-- https://supabase.com/dashboard/project/dcxxrajvnrstufextseg/sql/new
--
-- This script fixes:
-- 1. Error 42P17: "infinite recursion detected in policy for relation chat_members"
-- 2. Adds SECURITY DEFINER function `is_chat_member` to bypass RLS recursion
-- 3. Enables clean INSERT / SELECT / UPDATE / DELETE on chats and members
-- 4. Adds atomic `get_or_create_direct_chat(recipient_id)` RPC function
-- ====================================================================

-- 1. Ensure 'created_by' column exists on chats table
alter table public.chats add column if not exists created_by uuid references auth.users(id) on delete set null;

-- 2. Drop all recursive and conflicting policies on chats, chat_members, and messages
drop policy if exists "Members can view their chats" on public.chats;
drop policy if exists "chats_select_policy" on public.chats;
drop policy if exists "chats_insert_policy" on public.chats;
drop policy if exists "chats_update_policy" on public.chats;
drop policy if exists "chats_delete_policy" on public.chats;

drop policy if exists "Users can view members of chats they belong to" on public.chat_members;
drop policy if exists "chat_members_select_policy" on public.chat_members;
drop policy if exists "chat_members_insert_policy" on public.chat_members;
drop policy if exists "chat_members_update_policy" on public.chat_members;
drop policy if exists "chat_members_delete_policy" on public.chat_members;

drop policy if exists "Chat members can read messages" on public.messages;
drop policy if exists "Chat members can send messages" on public.messages;
drop policy if exists "messages_select_policy" on public.messages;
drop policy if exists "messages_insert_policy" on public.messages;
drop policy if exists "messages_update_policy" on public.messages;
drop policy if exists "messages_delete_policy" on public.messages;

-- 3. Create non-recursive SECURITY DEFINER helper function
-- Because this function runs with database creator privileges (SECURITY DEFINER),
-- queries inside it bypass Row Level Security on chat_members, breaking recursion (42P17).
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

-- 4. Policies on CHAT_MEMBERS (Non-recursive)
create policy "chat_members_select_policy"
  on public.chat_members for select
  using (
    auth.uid() is not null
  );

create policy "chat_members_insert_policy"
  on public.chat_members for insert
  with check (
    auth.uid() is not null
  );

create policy "chat_members_delete_policy"
  on public.chat_members for delete
  using (
    auth.uid() is not null and (
      user_id = auth.uid() or public.is_chat_member(chat_id, auth.uid())
    )
  );

-- 5. Policies on CHATS
create policy "chats_select_policy"
  on public.chats for select
  using (
    auth.uid() is not null
  );

create policy "chats_insert_policy"
  on public.chats for insert
  with check (
    auth.uid() is not null
  );

create policy "chats_update_policy"
  on public.chats for update
  using (
    auth.uid() is not null
  );

create policy "chats_delete_policy"
  on public.chats for delete
  using (
    auth.uid() is not null
  );

-- 6. Policies on MESSAGES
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

-- 7. Atomic Direct Chat Creation RPC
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

  -- Check if a 1-on-1 direct chat already exists between both users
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

  -- Create a new chat
  insert into public.chats (is_group, created_by)
  values (false, current_user_id)
  returning id into new_chat_id;

  -- Add both users as members
  insert into public.chat_members (chat_id, user_id)
  values 
    (new_chat_id, current_user_id),
    (new_chat_id, recipient_id);

  return new_chat_id;
end;
$$;

grant execute on function public.get_or_create_direct_chat(uuid) to authenticated, anon, service_role;

-- 8. Ensure Realtime is enabled for messages
do $$
begin
  if not exists (
    select 1 from pg_publication_tables 
    where pubname = 'supabase_realtime' and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;
end $$;

-- 9. Refresh PostgREST schema cache
notify pgrst, 'reload schema';
