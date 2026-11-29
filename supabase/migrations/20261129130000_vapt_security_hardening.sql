-- ============================================================================
-- Saylo VAPT Security Hardening Migration (VAPT-01, VAPT-02, VAPT-04)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- VAPT-01: Prevent client-side wallet balance minting & forged transactions
-- ----------------------------------------------------------------------------
drop policy if exists "Users can update their own wallet" on public.wallets;
drop policy if exists "Users can insert transactions" on public.wallet_transactions;

-- Revoke direct client execution of top_up_wallet (must only be called server-side)
revoke execute on function public.top_up_wallet(numeric, text) from public, anon, authenticated;
grant execute on function public.top_up_wallet(numeric, text) to service_role;

-- Idempotency table so a Paystack reference can never be credited twice
create table if not exists public.processed_payment_references (
  reference text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  amount numeric(14, 2) not null,
  created_at timestamptz not null default now()
);
alter table public.processed_payment_references enable row level security;

-- Server-only verified wallet credit RPC (called exclusively by service_role Edge Functions)
create or replace function public.credit_wallet_verified(
  p_user_id uuid,
  p_amount numeric,
  p_reference text,
  p_description text default 'Paystack Deposit'
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_wallet public.wallets%rowtype;
  v_new_balance numeric;
begin
  if p_user_id is null or p_amount is null or p_amount <= 0 or coalesce(trim(p_reference), '') = '' then
    return json_build_object('success', false, 'error', 'Invalid credit parameters');
  end if;

  -- Idempotency check
  insert into public.processed_payment_references (reference, user_id, amount)
  values (p_reference, p_user_id, p_amount)
  on conflict (reference) do nothing;

  if not found then
    select balance into v_new_balance from public.wallets where user_id = p_user_id;
    return json_build_object('success', true, 'already_processed', true, 'new_balance', coalesce(v_new_balance, 0));
  end if;

  select * into v_wallet from public.wallets where user_id = p_user_id for update;
  if not found then
    insert into public.wallets (user_id, balance, currency, account_number, tier)
    values (
      p_user_id,
      p_amount,
      'NGN',
      '01' || lpad(floor(random() * 100000000)::text, 8, '0'),
      'Tier 3 (BVN Linked)'
    )
    returning * into v_wallet;
    v_new_balance := p_amount;
  else
    v_new_balance := v_wallet.balance + p_amount;
    update public.wallets set balance = v_new_balance, updated_at = now() where id = v_wallet.id;
  end if;

  insert into public.wallet_transactions (wallet_id, user_id, type, amount, description)
  values (v_wallet.id, p_user_id, 'topup', p_amount, coalesce(p_description, 'Paystack Deposit'));

  return json_build_object('success', true, 'new_balance', v_new_balance);
end;
$$;

revoke execute on function public.credit_wallet_verified(uuid, numeric, text, text) from public, anon, authenticated;
grant execute on function public.credit_wallet_verified(uuid, numeric, text, text) to service_role;

-- ----------------------------------------------------------------------------
-- VAPT-02: Fix Broken Access Control (IDOR) on chats & chat_members
-- ----------------------------------------------------------------------------
drop policy if exists "chats_select_policy" on public.chats;
drop policy if exists "chats_insert_policy" on public.chats;
drop policy if exists "chats_update_policy" on public.chats;
drop policy if exists "chats_delete_policy" on public.chats;

create policy "chats_select_policy"
  on public.chats for select
  using (
    auth.uid() is not null and (
      created_by = auth.uid() or public.is_chat_member(id, auth.uid())
    )
  );

create policy "chats_insert_policy"
  on public.chats for insert
  with check (
    auth.uid() is not null and (created_by is null or created_by = auth.uid())
  );

create policy "chats_update_policy"
  on public.chats for update
  using (
    auth.uid() is not null and public.is_chat_member(id, auth.uid())
  );

create policy "chats_delete_policy"
  on public.chats for delete
  using (
    auth.uid() is not null and created_by = auth.uid()
  );

drop policy if exists "chat_members_select_policy" on public.chat_members;
drop policy if exists "chat_members_insert_policy" on public.chat_members;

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
      exists (
        select 1 from public.chats c
        where c.id = chat_id and c.created_by = auth.uid()
      )
      or public.is_chat_member(chat_id, auth.uid())
    )
  );

-- ----------------------------------------------------------------------------
-- VAPT-04: Prevent non-senders from tampering with message content/media_url
-- ----------------------------------------------------------------------------
create or replace function public.prevent_non_sender_message_tampering()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Allow service_role (auth.uid() is null) and the original sender to edit content
  if auth.uid() is not null and auth.uid() <> old.sender_id then
    if new.content is distinct from old.content
       or new.media_url is distinct from old.media_url
       or new.sender_id is distinct from old.sender_id
       or new.chat_id is distinct from old.chat_id then
      raise exception 'Only the message sender may edit message content';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_non_sender_message_tampering on public.messages;
create trigger trg_prevent_non_sender_message_tampering
  before update on public.messages
  for each row
  execute function public.prevent_non_sender_message_tampering();

notify pgrst, 'reload schema';
