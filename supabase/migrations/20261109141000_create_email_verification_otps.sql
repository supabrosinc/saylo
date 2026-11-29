create table if not exists public.email_verification_otps (
  email text primary key,
  otp_code text not null,
  expires_at timestamp with time zone not null,
  verified boolean not null default false,
  attempts integer not null default 0,
  created_at timestamp with time zone not null default timezone('utc'::text, now())
);

alter table public.email_verification_otps enable row level security;
