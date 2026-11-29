import { supabase } from '@/lib/supabase';

function normalizeBaseUrl(value: string) {
  return String(value || '').trim().replace(/\/+$/, '');
}

const SUPABASE_EDGE_BASE_URL = normalizeBaseUrl(
  process.env.EXPO_PUBLIC_SUPABASE_URL ? `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1` : ''
);
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';

function edgeHeaders() {
  return {
    'Content-Type': 'application/json',
    ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` } : {}),
  };
}

function isSessionForConfiguredSupabase(accessToken: string) {
  try {
    const payload = accessToken.split('.')[1];
    if (!payload || !process.env.EXPO_PUBLIC_SUPABASE_URL) return false;
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    const decoded = JSON.parse(atob(normalized.padEnd(normalized.length + ((4 - normalized.length % 4) % 4), '=')));
    const expectedUrl = normalizeBaseUrl(process.env.EXPO_PUBLIC_SUPABASE_URL);
    const expectedRef = expectedUrl.replace(/^https?:\/\//, '').split('.')[0];
    return decoded.ref === expectedRef || String(decoded.iss || '').includes(expectedRef) || String(decoded.iss || '').includes(expectedUrl);
  } catch {
    return false;
  }
}

export interface SendEmailOtpResult {
  success: boolean;
  message?: string;
  error?: string;
}

export interface VerifyEmailOtpResult {
  success: boolean;
  error?: string;
  email?: string;
  session?: {
    accessToken: string;
    refreshToken: string;
  };
}

/**
 * Normalizes email address to clean lowercase format.
 */
export function normalizeEmail(email: string): string {
  return String(email || '').trim().toLowerCase();
}

/**
 * Send 6-digit OTP code to the provided user's email via the Gmail SMTP service.
 */
export async function sendEmailOtpViaSmtp(email: string): Promise<SendEmailOtpResult> {
  const cleanEmail = normalizeEmail(email);
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { success: false, error: 'Please enter a valid email address.' };
  }

  // 1. Use Saylo's Supabase Edge Function, which owns the Gmail SMTP credentials.
  if (SUPABASE_EDGE_BASE_URL && SUPABASE_ANON_KEY) {
    try {
      const res = await fetch(`${SUPABASE_EDGE_BASE_URL}/register-email-otp-send`, {
        method: 'POST', headers: edgeHeaders(), body: JSON.stringify({ email: cleanEmail }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && (data?.ok || data?.success)) {
        return { success: true, message: data.message || data.data?.message || `We sent a 6-digit verification code to ${cleanEmail}` };
      }
      console.warn('Saylo email OTP Edge Function error:', data?.error?.message || data?.error || res.status);
    } catch (edgeErr: any) {
      console.warn('Saylo email OTP Edge Function unavailable:', edgeErr?.message);
    }
  }

  return {
    success: false,
    error: 'Saylo email verification is currently unavailable. Please try again later.',
  };
}

/**
 * Verify 6-digit OTP code entered by the user.
 * Never logs in with mock or fake profile data on failure.
 */
export async function verifyEmailOtpViaSmtp(
  email: string,
  otpCode: string
): Promise<VerifyEmailOtpResult> {
  const cleanEmail = normalizeEmail(email);
  const cleanCode = String(otpCode || '').trim();

  if (!cleanEmail || !cleanCode || cleanCode.length < 6) {
    return { success: false, error: 'Please enter the 6-digit verification code.' };
  }

  // 1. Saylo Supabase Edge Function verification creates the Supabase session.
  if (SUPABASE_EDGE_BASE_URL && SUPABASE_ANON_KEY) {
    try {
      const res = await fetch(`${SUPABASE_EDGE_BASE_URL}/register-email-otp-verify`, {
        method: 'POST', headers: edgeHeaders(), body: JSON.stringify({ email: cleanEmail, otp: cleanCode }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && (data?.ok || data?.verified || data?.data?.verified)) {
        const session = data?.data?.session || data?.session;
        if (!session?.accessToken || !session?.refreshToken) {
          return { success: false, error: 'Email verified, but the authentication session could not be created.' };
        }
        if (!isSessionForConfiguredSupabase(session.accessToken)) {
          return { success: false, error: 'The authentication service returned a session for the wrong Supabase project. Please try again after the Saylo authentication service is updated.' };
        }
        const { error: sessionError } = await supabase.auth.setSession({
          access_token: session.accessToken,
          refresh_token: session.refreshToken,
        });
        if (sessionError) return { success: false, error: sessionError.message };
        return { success: true, email: cleanEmail };
      }
      console.warn('Saylo email OTP verify Edge Function error:', data?.error?.message || data?.error || res.status);
    } catch (edgeErr: any) {
      console.warn('Saylo email OTP verify Edge Function unavailable:', edgeErr?.message);
    }
  }

  return {
    success: false,
    error: 'Saylo email verification is currently unavailable. Please request a new code later.',
  };
}
