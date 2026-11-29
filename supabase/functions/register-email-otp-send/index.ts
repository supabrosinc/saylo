import { createClient } from 'npm:@supabase/supabase-js@2';
import nodemailer from 'npm:nodemailer@6.9.13';
import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

function env(name: string) {
  return String(Deno.env.get(name) || '').trim();
}

function normalizeEmail(email: string) {
  const value = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new Error('Enter a valid email address.');
  return value;
}

function adminClient() {
  return createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function gmailTransport() {
  const user = env('GMAIL_SMTP_USER');
  // Google displays app passwords in four-character groups, but SMTP expects
  // the same password without spaces.
  const pass = (env('GMAIL_SMTP_PASS') || env('GMAIL_SMTP_APP_PASSWORD')).replace(/\s+/g, '');
  const from = env('GMAIL_SMTP_FROM') || user;
  if (!user || !pass || !from) throw new Error('Gmail SMTP is not configured.');
  return {
    from: `"${env('GMAIL_SMTP_FROM_NAME') || 'Saylo'}" <${from}>`,
    transporter: nodemailer.createTransport({
      host: 'smtp.gmail.com', port: 465, secure: true, requireTLS: true,
      auth: { user, pass }, connectionTimeout: 30_000, greetingTimeout: 30_000, socketTimeout: 30_000,
    }),
  };
}

function buildEmailHtml(otp: string, expiresInMinutes: number) {
  const logoUrl = 'https://mobile-connectdev.duura.online/assets/images/saylo-logo.png';
  return `
    <div style="margin:0;padding:24px 12px;background:#f6f7fb;font-family:Arial,'Segoe UI',sans-serif;color:#111827;">
      <div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #e7e9ef;border-radius:24px;overflow:hidden;">
        <div style="padding:34px 24px 30px;background:#09090b;color:#fff;text-align:center;">
          <img src="${logoUrl}" alt="Saylo" width="60" height="60" style="display:block;width:60px;height:60px;border-radius:16px;margin:0 auto 16px;background:#fff;padding:8px;object-fit:contain;" />
          <div style="font-size:15px;letter-spacing:.08em;font-weight:800;margin-bottom:8px;">Saylo</div>
          <h1 style="margin:0;font-size:25px;line-height:1.3;">Let’s get you chatting</h1>
        </div>
        <div style="padding:34px 28px 30px;">
          <p style="margin:0 0 14px;font-size:16px;line-height:1.7;">Hi there,</p>
          <p style="margin:0 0 22px;font-size:15px;line-height:1.7;color:#60646c;">Use this one-time code to verify your email and continue to your Saylo conversations.</p>
          <div style="margin:0 0 24px;padding:24px 20px;border-radius:18px;background:#f0f0f3;border:1px solid #e0e1e6;text-align:center;">
            <div style="font-size:11px;letter-spacing:.2em;font-weight:700;color:#60646c;margin-bottom:12px;">YOUR SAYLO CODE</div>
            <div style="font-size:36px;font-weight:800;letter-spacing:.28em;color:#111827;font-family:'Courier New',monospace;">${otp}</div>
          </div>
          <p style="margin:0 0 10px;font-size:14px;line-height:1.7;color:#60646c;">This code expires in <strong style="color:#111827;">${expiresInMinutes} minutes</strong>.</p>
          <p style="margin:0;font-size:13px;line-height:1.7;color:#8b8f98;">If you didn’t request this code, you can safely ignore this email.</p>
        </div>
        <div style="padding:18px 28px;background:#fafafa;border-top:1px solid #eeeeF2;text-align:center;font-size:12px;color:#8b8f98;">Saylo &bull; Conversations that feel closer</div>
      </div>
    </div>`;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ ok: false, error: { message: 'Method not allowed.' } }, 405);

  try {
    const body = await req.json().catch(() => ({}));
    const email = normalizeEmail(body?.email);
    const expiryMinutes = Math.max(3, Number(env('EMAIL_OTP_EXPIRY_MINUTES') || 10));
    const supabase = adminClient();

    // Rate-limit / cooldown: prevent OTP bombing & attempt-counter resets within 45 seconds
    const { data: existingOtp } = await supabase
      .from('email_verification_otps')
      .select('expires_at')
      .eq('email', email)
      .maybeSingle();

    if (existingOtp?.expires_at) {
      const createdAtMs = new Date(existingOtp.expires_at).getTime() - expiryMinutes * 60_000;
      if (Date.now() - createdAtMs < 45_000) {
        return json(
          { ok: false, error: { message: 'Please wait 45 seconds before requesting another verification code.' } },
          429
        );
      }
    }

    // Cryptographically secure 6-digit OTP
    const randBuf = new Uint32Array(1);
    crypto.getRandomValues(randBuf);
    const otp = `${randBuf[0] % 1_000_000}`.padStart(6, '0');
    const expiresAt = new Date(Date.now() + expiryMinutes * 60_000).toISOString();

    await supabase.from('email_verification_otps').delete().eq('email', email);
    const { error: insertError } = await supabase.from('email_verification_otps').insert({
      email, otp_code: otp, expires_at: expiresAt, verified: false, attempts: 0,
    });
    if (insertError) throw new Error(insertError.message);

    const { transporter, from } = gmailTransport();
    await transporter.sendMail({
      from, to: email, subject: 'Your Saylo verification code',
      text: `Your Saylo verification code is ${otp}. It expires in ${expiryMinutes} minutes.`,
      html: buildEmailHtml(otp, expiryMinutes),
    });

    return json({ ok: true, data: { email, expiresAt, resendAvailableAt: new Date(Date.now() + 30_000).toISOString() } });
  } catch (error) {
    return json({ ok: false, error: { message: error instanceof Error ? error.message : 'Unable to send verification email.' } }, 502);
  }
});
