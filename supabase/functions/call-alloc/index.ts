import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.8';
import { corsHeaders } from '../_shared/cors.ts';
import { generateIceServers } from '../_shared/turn.ts';

/**
 * POST /functions/v1/call-alloc
 * Modeled after ICQ's /webrtc/alloc & Telegram's phone.requestCall:
 * 1. Verifies caller JWT
 * 2. Checks blocked_users & active call (busy) state
 * 3. Creates persistent `calls` record in Postgres
 * 4. Generates time-limited coturn HMAC-SHA1 ICE/TURN credentials
 * 5. Sends high-priority Expo Push wakeup if callee has a registered push token
 */

interface CallAllocPayload {
  calleeId: string;
  callType?: 'audio' | 'video';
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    const authHeader = req.headers.get('Authorization');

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

    const body: CallAllocPayload = await req.json();
    const { calleeId, callType = 'audio' } = body;
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!calleeId || !uuidRegex.test(calleeId) || calleeId === user.id) {
      return new Response(JSON.stringify({ error: 'Valid UUID calleeId is required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 1. Check if either user has blocked the other
    const { data: blocks } = await supabaseAdmin
      .from('blocked_users')
      .select('id')
      .or(
        `and(blocker_id.eq.${calleeId},blocked_id.eq.${user.id}),and(blocker_id.eq.${user.id},blocked_id.eq.${calleeId})`
      )
      .limit(1);

    if (blocks && blocks.length > 0) {
      return new Response(JSON.stringify({ error: 'Cannot call this user', code: 'BLOCKED' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 2. Check if callee is already on an active call (ringing/accepted within last 2 minutes)
    const twoMinAgo = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    const { data: activeCalls } = await supabaseAdmin
      .from('calls')
      .select('id')
      .or(`callee_id.eq.${calleeId},caller_id.eq.${calleeId}`)
      .in('status', ['ringing', 'accepted'])
      .gte('started_at', twoMinAgo)
      .limit(1);

    if (activeCalls && activeCalls.length > 0) {
      return new Response(JSON.stringify({ error: 'User is currently busy on another call', code: 'BUSY' }), {
        status: 409,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 3. Create call record
    const roomName = `saylo_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    const { data: callRow, error: insertError } = await supabaseAdmin
      .from('calls')
      .insert({
        room_name: roomName,
        caller_id: user.id,
        callee_id: calleeId,
        call_type: callType,
        status: 'ringing',
      })
      .select()
      .single();

    if (insertError || !callRow) {
      throw insertError || new Error('Could not create call record');
    }

    // 4. Generate ephemeral STUN/TURN credentials
    const iceServers = await generateIceServers(user.id);

    // 5. Wake up callee via Expo Push Notification (best-effort, non-blocking)
    try {
      const [{ data: callerProfile }, { data: tokens }] = await Promise.all([
        supabaseAdmin.from('profiles').select('name, avatar_url').eq('id', user.id).maybeSingle(),
        supabaseAdmin.from('device_push_tokens').select('expo_push_token').eq('user_id', calleeId),
      ]);

      const pushTokens = (tokens || [])
        .map((t: any) => t.expo_push_token)
        .filter((t: any) => typeof t === 'string' && t.startsWith('ExponentPushToken'));

      if (pushTokens.length > 0) {
        const callerName = callerProfile?.name || 'Saylo User';
        await fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            pushTokens.map((to: string) => ({
              to,
              sound: 'default',
              priority: 'high',
              title: callType === 'video' ? 'Incoming Video Call' : 'Incoming Voice Call',
              body: `${callerName} is calling you on Saylo`,
              data: {
                type: 'incoming_call',
                callId: callRow.id,
                roomName,
                callType,
                callerId: user.id,
                callerName,
                callerAvatar: callerProfile?.avatar_url || null,
              },
            }))
          ),
        });
      }
    } catch (pushErr) {
      console.warn('[call-alloc] Push notification failed (non-fatal):', pushErr);
    }

    return new Response(
      JSON.stringify({
        success: true,
        call: callRow,
        iceServers,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message || 'Internal error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
