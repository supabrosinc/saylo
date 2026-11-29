-- Saylo manual registration: store date of birth on the user's profile.
-- Run this once in the Supabase SQL editor before testing registration.

alter table public.profiles
  add column if not exists date_of_birth date;

