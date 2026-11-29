-- ============================================================================
-- Saylo Self-Hosted WebRTC Calling Schema (Telegram / ICQ style)
-- Tables: calls, call_signals, device_push_tokens
-- ============================================================================

create table if not exists public.calls (
  id uuid primary key default gen_random_uuid(),
  room_name text not null,
  caller_id uuid not null references public.profiles(id) on delete cascade,
  callee_id uuid not null references public.profiles(id) on delete cascade,
  call_type text not null check (call_type in ('audio', 'video')) default 'audio',
  status text not null check (
    status in ('ringing', 'accepted', 'declined', 'missed', 'cancelled', 'busy', 'ended')
  ) default 'ringing',
  started_at timestamptz not null default now(),
  answered_at timestamptz,
  ended_at timestamptz,
  duration_seconds integer not null default 0,
  end_reason text,
  created_at timestamptz not null default now()
);

create index if not exists idx_calls_caller_id on public.calls (caller_id, created_at desc);
create index if not exists idx_calls_callee_id on public.calls (callee_id, created_at desc);
create index if not exists idx_calls_active_status on public.calls (callee_id, status)
  where status in ('ringing', 'accepted');

create table if not exists public.call_signals (
  id uuid primary key default gen_random_uuid(),
  call_id uuid not null references public.calls(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  signal_type text not null check (
    signal_type in ('offer', 'answer', 'ice-candidate', 'invite', 'accept', 'decline', 'cancel', 'end', 'busy')
  ),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_call_signals_call_id on public.call_signals (call_id, created_at asc);

create table if not exists public.device_push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  platform text not null check (platform in ('ios', 'android', 'web')),
  expo_push_token text,
  fcm_token text,
  voip_token text,
  updated_at timestamptz not null default now(),
  unique (user_id, platform)
);

-- Enable Row Level Security
alter table public.calls enable row level security;
alter table public.call_signals enable row level security;
alter table public.device_push_tokens enable row level security;

-- Policies for calls
drop policy if exists "Participants can view their calls" on public.calls;
create policy "Participants can view their calls"
  on public.calls for select
  using (auth.uid() = caller_id or auth.uid() = callee_id);

drop policy if exists "Caller can create calls" on public.calls;
create policy "Caller can create calls"
  on public.calls for insert
  with check (auth.uid() = caller_id);

drop policy if exists "Participants can update their calls" on public.calls;
create policy "Participants can update their calls"
  on public.calls for update
  using (auth.uid() = caller_id or auth.uid() = callee_id);

-- Policies for call_signals
drop policy if exists "Participants can view call signals" on public.call_signals;
create policy "Participants can view call signals"
  on public.call_signals for select
  using (auth.uid() = sender_id or auth.uid() = recipient_id);

drop policy if exists "Sender can insert call signals" on public.call_signals;
create policy "Sender can insert call signals"
  on public.call_signals for insert
  with check (auth.uid() = sender_id);

-- Policies for device_push_tokens
drop policy if exists "Users manage own push tokens" on public.device_push_tokens;
create policy "Users manage own push tokens"
  on public.device_push_tokens for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
