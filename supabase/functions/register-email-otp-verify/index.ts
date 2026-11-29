import { createClient } from 'npm:@supabase/supabase-js@2';
import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const env = (name: string) => String(Deno.env.get(name) || '').trim();

function emailValue(value: string) {
  const email = String(value || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid email address.');
  return email;
}
function adminClient() {
  return createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false, autoRefreshToken: false } });
}

async function createSession(email: string, admin: ReturnType<typeof adminClient>) {
  // Keep the temporary password below Supabase's 72-character limit.
  const password = `${crypto.randomUUID()}-S9!`;
  const { data: users, error: listError } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (listError) throw new Error(listError.message);
  const existing = users.users.find((user) => user.email?.toLowerCase() === email);
  let userId = existing?.id;
  if (!userId) {
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { registration_method: 'manual' } });
    if (error || !data.user) throw new Error(error?.message || 'Could not create Saylo user.');
    userId = data.user.id;
  } else {
    const { error } = await admin.auth.admin.updateUserById(userId, { password, email_confirm: true });
    if (error) throw new Error(error.message);
  }
  const auth = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await auth.auth.signInWithPassword({ email, password });
  if (error || !data.session) throw new Error(error?.message || 'Could not create Saylo session.');
  return { userId, accessToken: data.session.access_token, refreshToken: data.session.refresh_token };
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ ok: false, error: { message: 'Method not allowed.' } }, 405);
  try {
    const body = await req.json().catch(() => ({}));
    const email = emailValue(body?.email);
    const otp = String(body?.otp || '').trim();
    if (!/^\d{6}$/.test(otp)) throw new Error('Enter the 6-digit verification code.');
    const admin = adminClient();
    const { data, error } = await admin.from('email_verification_otps').select('email, otp_code, expires_at, verified, attempts').eq('email', email).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error('No verification code was found. Request a new OTP.');
    if (data.verified) throw new Error('This verification code has already been used. Request a new OTP.');
    if (new Date(data.expires_at).getTime() <= Date.now()) {
      await admin.from('email_verification_otps').delete().eq('email', email);
      throw new Error('This verification code has expired.');
    }
    if ((data.attempts || 0) >= 5) throw new Error('Too many invalid attempts. Request a new OTP.');
    if (!timingSafeEqual(String(data.otp_code || ''), otp)) {
      await admin.from('email_verification_otps').update({ attempts: (data.attempts || 0) + 1 }).eq('email', email);
      throw new Error('Invalid verification code.');
    }
    // Single-use OTP: delete immediately upon verification to prevent replay attacks
    const { error: deleteError } = await admin.from('email_verification_otps').delete().eq('email', email);
    if (deleteError) throw new Error(deleteError.message);
    return json({ ok: true, data: { verified: true, email, session: await createSession(email, admin) } });
  } catch (error) {
    return json({ ok: false, error: { message: error instanceof Error ? error.message : 'Verification failed.' } }, 400);
  }
});
