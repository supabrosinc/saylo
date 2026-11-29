import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.8';
import { corsHeaders } from '../_shared/cors.ts';

/**
 * POST /functions/v1/paystack-checkout
 * Server-side Paystack payment initialization & verification.
 * Keeps PAYSTACK_SECRET_KEY strictly on the server (set via `supabase secrets set PAYSTACK_SECRET_KEY=...`).
 */

interface PaystackRequest {
  action: 'initialize' | 'verify';
  email?: string;
  amountInNaira?: number;
  reference?: string;
  callbackUrl?: string;
  metadata?: Record<string, unknown>;
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    const paystackSecretKey = (Deno.env.get('PAYSTACK_SECRET_KEY') || '').trim();
    const authHeader = req.headers.get('Authorization');

    if (!paystackSecretKey) {
      return new Response(
        JSON.stringify({ error: 'Paystack server secret key is not configured.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);
    const token = authHeader.replace('Bearer ', '');
    const {
      data: { user },
      error: userError,
    } = await supabaseAdmin.auth.getUser(token);

    if (userError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body: PaystackRequest = await req.json();

    if (body.action === 'initialize') {
      const amountInNaira = Number(body.amountInNaira || 0);
      if (!body.email || !isFinite(amountInNaira) || amountInNaira < 100) {
        return new Response(
          JSON.stringify({ error: 'Valid email and minimum amount of 100 NGN are required.' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const reference =
        body.reference ||
        `saylo_${Date.now()}_${crypto.randomUUID().replace(/-/g, '').slice(0, 8)}`;
      const amountInKobo = Math.round(amountInNaira * 100);

      const res = await fetch('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${paystackSecretKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: body.email,
          amount: amountInKobo,
          reference,
          currency: 'NGN',
          callback_url: body.callbackUrl,
          metadata: {
            user_id: user.id,
            app: 'Saylo Wallet',
            ...(body.metadata || {}),
          },
        }),
      });

      const data = await res.json();
      if (data.status && data.data) {
        return new Response(
          JSON.stringify({
            success: true,
            authorizationUrl: data.data.authorization_url,
            accessCode: data.data.access_code,
            reference: data.data.reference || reference,
          }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({
          success: false,
          reference,
          error: data.message || 'Failed to initialize Paystack transaction',
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (body.action === 'verify') {
      if (!body.reference) {
        return new Response(JSON.stringify({ error: 'reference is required' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const res = await fetch(
        `https://api.paystack.co/transaction/verify/${encodeURIComponent(body.reference)}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${paystackSecretKey}`,
            'Content-Type': 'application/json',
          },
        }
      );

      const data = await res.json();
      if (data.status && data.data) {
        const isPaid = data.data.status === 'success';
        const amountInNaira = data.data.amount ? data.data.amount / 100 : undefined;
        let creditedBalance: number | undefined;

        // VAPT-01: Credit wallet exclusively server-side with idempotent reference check
        if (isPaid && amountInNaira && amountInNaira > 0) {
          const ref = data.data.reference || body.reference;
          const shortRef = ref.length > 8 ? ref.slice(-8) : ref;
          const { data: creditRes } = await supabaseAdmin.rpc('credit_wallet_verified', {
            p_user_id: user.id,
            p_amount: amountInNaira,
            p_reference: ref,
            p_description: `Paystack Deposit (${shortRef})`,
          });
          if (creditRes?.new_balance !== undefined) {
            creditedBalance = Number(creditRes.new_balance);
          }
        }

        return new Response(
          JSON.stringify({
            success: true,
            paid: isPaid,
            amountInNaira,
            newBalance: creditedBalance,
            status: data.data.status,
            gatewayResponse: data.data.gateway_response,
            paidAt: data.data.paid_at,
            channel: data.data.channel,
            reference: data.data.reference || body.reference,
          }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({
          success: false,
          paid: false,
          status: 'failed',
          reference: body.reference,
          error: data.message || 'Could not verify transaction',
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(JSON.stringify({ error: 'Invalid action' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message || 'Internal error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
