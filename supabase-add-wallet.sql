-- =======================================================
-- Saylo App - Wallets & Transactions Database Schema (Nigerian Local Banking)
-- Run this in your Supabase SQL Editor:
-- https://supabase.com/dashboard/project/dcxxrajvnrstufextseg/sql/new
-- =======================================================

-- 1. Create WALLETS Table
create table if not exists public.wallets (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null unique,
  balance numeric(14, 2) not null default 0.00,
  currency text not null default 'NGN',
  account_number text not null,
  iban text null,
  tier text not null default 'Tier 3 (BVN Linked)',
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
  constraint wallets_user_id_key unique(user_id)
);

-- Enable RLS on wallets
alter table public.wallets enable row level security;

-- Policies for wallets
drop policy if exists "Users can view their own wallet" on public.wallets;
create policy "Users can view their own wallet"
  on public.wallets for select
  using ( auth.uid() is not null and auth.uid() = user_id );

drop policy if exists "Users can insert their own wallet" on public.wallets;
create policy "Users can insert their own wallet"
  on public.wallets for insert
  with check ( auth.uid() is not null and auth.uid() = user_id );

drop policy if exists "Users can update their own wallet" on public.wallets;
create policy "Users can update their own wallet"
  on public.wallets for update
  using ( auth.uid() is not null and auth.uid() = user_id );

-- 2. Create WALLET_TRANSACTIONS Table
create table if not exists public.wallet_transactions (
  id uuid default gen_random_uuid() primary key,
  wallet_id uuid references public.wallets(id) on delete cascade not null,
  user_id uuid references auth.users(id) on delete cascade not null,
  recipient_id uuid references public.profiles(id) on delete set null,
  recipient_name text,
  type text not null check (type in ('topup', 'transfer_out', 'transfer_in')),
  amount numeric(14, 2) not null,
  description text,
  status text not null default 'completed',
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Enable RLS on wallet_transactions
alter table public.wallet_transactions enable row level security;

-- Policies for wallet_transactions
drop policy if exists "Users can view their own transactions" on public.wallet_transactions;
create policy "Users can view their own transactions"
  on public.wallet_transactions for select
  using ( auth.uid() is not null and auth.uid() = user_id );

drop policy if exists "Users can insert transactions" on public.wallet_transactions;
create policy "Users can insert transactions"
  on public.wallet_transactions for insert
  with check ( auth.uid() is not null and auth.uid() = user_id );

-- 3. Stored Procedure for Atomic Wallet Top-Up
create or replace function public.top_up_wallet(
  p_amount numeric,
  p_description text default 'Top Up'
)
returns json
language plpgsql
security definer
as $$
declare
  v_user_id uuid := auth.uid();
  v_wallet public.wallets%rowtype;
  v_new_balance numeric;
begin
  if v_user_id is null then
    return json_build_object('success', false, 'error', 'Unauthorized');
  end if;
  if p_amount <= 0 then
    return json_build_object('success', false, 'error', 'Amount must be greater than zero');
  end if;

  select * into v_wallet from public.wallets where user_id = v_user_id for update;
  if not found then
    insert into public.wallets (user_id, balance, currency, account_number, tier)
    values (
      v_user_id,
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
  values (v_wallet.id, v_user_id, 'topup', p_amount, coalesce(p_description, 'Top Up'));

  return json_build_object('success', true, 'new_balance', v_new_balance);
end;
$$;

-- 4. Stored Procedure for Atomic Peer-to-Peer Transfer
create or replace function public.transfer_wallet_funds(
  p_recipient_id uuid,
  p_amount numeric,
  p_note text default 'Transfer'
)
returns json
language plpgsql
security definer
as $$
declare
  v_sender_id uuid := auth.uid();
  v_sender_wallet public.wallets%rowtype;
  v_recipient_wallet public.wallets%rowtype;
  v_recipient_name text;
  v_sender_name text;
begin
  if v_sender_id is null then
    return json_build_object('success', false, 'error', 'Unauthorized');
  end if;
  if v_sender_id = p_recipient_id then
    return json_build_object('success', false, 'error', 'Cannot transfer to yourself');
  end if;
  if p_amount <= 0 then
    return json_build_object('success', false, 'error', 'Amount must be greater than zero');
  end if;

  -- Lock sender wallet
  select * into v_sender_wallet from public.wallets where user_id = v_sender_id for update;
  if not found then
    return json_build_object('success', false, 'error', 'Sender wallet not found');
  end if;

  if v_sender_wallet.balance < p_amount then
    return json_build_object('success', false, 'error', 'Insufficient funds');
  end if;

  -- Ensure recipient wallet exists
  select * into v_recipient_wallet from public.wallets where user_id = p_recipient_id for update;
  if not found then
    insert into public.wallets (user_id, balance, currency, account_number, tier)
    values (
      p_recipient_id,
      0.00,
      v_sender_wallet.currency,
      '01' || lpad(floor(random() * 100000000)::text, 8, '0'),
      'Tier 3 (BVN Linked)'
    )
    returning * into v_recipient_wallet;
  end if;

  select name into v_recipient_name from public.profiles where id = p_recipient_id;
  select name into v_sender_name from public.profiles where id = v_sender_id;

  -- Deduct from sender
  update public.wallets
  set balance = balance - p_amount, updated_at = now()
  where id = v_sender_wallet.id;

  -- Add to recipient
  update public.wallets
  set balance = balance + p_amount, updated_at = now()
  where id = v_recipient_wallet.id;

  -- Record sender transaction
  insert into public.wallet_transactions (wallet_id, user_id, recipient_id, recipient_name, type, amount, description)
  values (v_sender_wallet.id, v_sender_id, p_recipient_id, coalesce(v_recipient_name, 'Contact'), 'transfer_out', -p_amount, coalesce(p_note, 'Transfer sent'));

  -- Record recipient transaction
  insert into public.wallet_transactions (wallet_id, user_id, recipient_id, recipient_name, type, amount, description)
  values (v_recipient_wallet.id, p_recipient_id, v_sender_id, coalesce(v_sender_name, 'Contact'), 'transfer_in', p_amount, coalesce(p_note, 'Transfer received'));

  return json_build_object('success', true, 'new_balance', v_sender_wallet.balance - p_amount);
end;
$$;

-- 5. Auto-create wallets for existing profiles that don't have one
insert into public.wallets (user_id, balance, currency, account_number, tier)
select 
  p.id,
  0.00,
  'NGN',
  '01' || lpad(floor(random() * 100000000)::text, 8, '0'),
  'Tier 3 (BVN Linked)'
from public.profiles p
left join public.wallets w on w.user_id = p.id
where w.id is null
on conflict (user_id) do nothing;

-- 6. Create USER_BANK_ACCOUNTS Table (for user linked / primary bank accounts)
create table if not exists public.user_bank_accounts (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  bank_name text not null default 'Saylo MFB',
  account_number text not null,
  account_name text not null,
  bank_code text null,
  is_primary boolean not null default true,
  is_active boolean not null default true,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Enable RLS on user_bank_accounts
alter table public.user_bank_accounts enable row level security;

-- Policies for user_bank_accounts
drop policy if exists "Users can view their own bank accounts" on public.user_bank_accounts;
create policy "Users can view their own bank accounts"
  on public.user_bank_accounts for select
  using ( auth.uid() is not null and auth.uid() = user_id );

drop policy if exists "Users can insert their own bank accounts" on public.user_bank_accounts;
create policy "Users can insert their own bank accounts"
  on public.user_bank_accounts for insert
  with check ( auth.uid() is not null and auth.uid() = user_id );

drop policy if exists "Users can update their own bank accounts" on public.user_bank_accounts;
create policy "Users can update their own bank accounts"
  on public.user_bank_accounts for update
  using ( auth.uid() is not null and auth.uid() = user_id );

drop policy if exists "Users can delete their own bank accounts" on public.user_bank_accounts;
create policy "Users can delete their own bank accounts"
  on public.user_bank_accounts for delete
  using ( auth.uid() is not null and auth.uid() = user_id );
