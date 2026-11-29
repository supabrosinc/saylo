-- ====================================================================
-- Saylo App - INITIAL SEED DATA (PROFILES, CHATS & MESSAGES)
-- Run this in your Supabase SQL Editor if you want to populate
-- actual initial conversations, contacts, and message history!
-- https://supabase.com/dashboard/project/_/sql
-- ====================================================================

-- 1. Insert Initial Profiles (using fixed UUIDs for referential integrity)
insert into public.profiles (id, name, handle, avatar_url, bio, status, phone, created_at, updated_at)
values
  (
    '00000000-0000-0000-0000-000000000001',
    'Rafael Mante',
    '@rafaelmante',
    'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
    'Product Designer @ Saylo. Designing playful, minimal experiences.',
    'Working on component variants 🎨',
    '+1 (555) 234-8901',
    now(),
    now()
  ),
  (
    '00000000-0000-0000-0000-000000000002',
    'Katherine Bernhard',
    '@kbernhard',
    'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=150',
    'Frontend Architect. Building responsive mobile & web apps.',
    'In flow mode 🎧',
    '+1 (555) 782-9014',
    now(),
    now()
  ),
  (
    '00000000-0000-0000-0000-000000000003',
    'Terrence Lemke',
    '@terrence_l',
    'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=150',
    'Outdoor enthusiast & UI developer. Exploring new design tokens.',
    'Available for design review 🚀',
    '+1 (555) 349-1102',
    now(),
    now()
  ),
  (
    '00000000-0000-0000-0000-000000000004',
    'Alyssa Wisozk-Kihn',
    '@alyssawk',
    'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150',
    'UX Researcher. Gathering user feedback for next-gen chats.',
    'Conducting user tests 📋',
    '+1 (555) 901-4432',
    now(),
    now()
  ),
  (
    '00000000-0000-0000-0000-000000000005',
    'Andrew Legros',
    '@andrew_legros',
    'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150',
    'Design Systems Lead. Tokens, variants, and component libraries.',
    'Reviewing pull requests ☕',
    '+1 (555) 612-8873',
    now(),
    now()
  ),
  (
    '00000000-0000-0000-0000-000000000006',
    'Dixie Haag',
    '@dixiehaag',
    'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=150',
    'Brand & Motion Designer. Crafting smooth micro-animations.',
    'Animating SVG icons ✨',
    '+1 (555) 438-9921',
    now(),
    now()
  )
on conflict (id) do update set
  name = excluded.name,
  handle = excluded.handle,
  bio = excluded.bio,
  status = excluded.status,
  updated_at = now();

-- 2. Insert Initial Conversations
insert into public.chats (id, is_group, name, created_at, updated_at)
values
  ('11111111-1111-1111-1111-111111111101', false, 'Rafael & Saad', now() - interval '2 days', now() - interval '5 minutes'),
  ('11111111-1111-1111-1111-111111111102', false, 'Katherine & Saad', now() - interval '3 days', now() - interval '20 minutes'),
  ('11111111-1111-1111-1111-111111111103', false, 'Terrence & Saad', now() - interval '4 days', now() - interval '1 hour'),
  ('11111111-1111-1111-1111-111111111104', false, 'Alyssa & Saad', now() - interval '5 days', now() - interval '2 hours'),
  ('11111111-1111-1111-1111-111111111105', false, 'Andrew & Saad', now() - interval '6 days', now() - interval '3 hours'),
  ('11111111-1111-1111-1111-111111111106', false, 'Dixie & Saad', now() - interval '7 days', now() - interval '4 hours')
on conflict (id) do nothing;

-- 3. Insert Chat Memberships
insert into public.chat_members (chat_id, user_id, joined_at)
values
  ('11111111-1111-1111-1111-111111111101', '00000000-0000-0000-0000-000000000001', now()),
  ('11111111-1111-1111-1111-111111111102', '00000000-0000-0000-0000-000000000002', now()),
  ('11111111-1111-1111-1111-111111111103', '00000000-0000-0000-0000-000000000003', now()),
  ('11111111-1111-1111-1111-111111111104', '00000000-0000-0000-0000-000000000004', now()),
  ('11111111-1111-1111-1111-111111111105', '00000000-0000-0000-0000-000000000005', now()),
  ('11111111-1111-1111-1111-111111111106', '00000000-0000-0000-0000-000000000006', now())
on conflict (chat_id, user_id) do nothing;

-- 4. Insert Initial Messages
insert into public.messages (id, chat_id, sender_id, content, created_at, is_read)
values
  (
    '22222222-2222-2222-2222-222222222201',
    '11111111-1111-1111-1111-111111111101',
    '00000000-0000-0000-0000-000000000001',
    'Figma ipsum component variant main',
    now() - interval '15 minutes',
    true
  ),
  (
    '22222222-2222-2222-2222-222222222202',
    '11111111-1111-1111-1111-111111111102',
    '00000000-0000-0000-0000-000000000002',
    'Hey Saad, checking out the mobile design tokens!',
    now() - interval '30 minutes',
    true
  ),
  (
    '22222222-2222-2222-2222-222222222203',
    '11111111-1111-1111-1111-111111111103',
    '00000000-0000-0000-0000-000000000003',
    'Available for design review whenever you are ready.',
    now() - interval '1 hour',
    false
  )
on conflict (id) do nothing;

-- 5. Insert Initial Stories
insert into public.stories (id, user_id, media_url, media_type, caption, created_at, expires_at)
values
  (
    '33333333-3333-3333-3333-333333333301',
    '00000000-0000-0000-0000-000000000001',
    'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=800',
    'image',
    'Morning breeze by the coast 🌊',
    now() - interval '2 hours',
    now() + interval '22 hours'
  ),
  (
    '33333333-3333-3333-3333-333333333302',
    '00000000-0000-0000-0000-000000000002',
    'https://images.unsplash.com/photo-1519681393784-d120267933ba?w=800',
    'image',
    'Stargazing high in the mountains 🏔️✨',
    now() - interval '4 hours',
    now() + interval '20 hours'
  ),
  (
    '33333333-3333-3333-3333-333333333303',
    '00000000-0000-0000-0000-000000000003',
    'https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?w=800',
    'image',
    'Brewing fresh single-origin espresso ☕',
    now() - interval '6 hours',
    now() + interval '18 hours'
  ),
  (
    '33333333-3333-3333-3333-333333333304',
    '00000000-0000-0000-0000-000000000004',
    'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=800',
    'image',
    'Design review went amazing today! Excited for launch 🚀',
    now() - interval '8 hours',
    now() + interval '16 hours'
  )
on conflict (id) do nothing;
