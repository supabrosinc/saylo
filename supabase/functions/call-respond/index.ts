import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.8';
import { corsHeaders } from '../_shared/cors.ts';
import { generateIceServers } from '../_shared/turn.ts';

/**
 * POST /functions/v1/call-respond
 * Modeled after Telegram's phone.acceptCall / phone.discardCall:
 * - action = 'accept'  -> marks call accepted, sets answered_at, returns fresh TURN iceServers
 * - action = 'decline' | 'cancel' | 'missed' | 'busy' | 'end' -> finalizes call, computes duration, logs in chat
 */

interface CallRespondPayload {
  callId: string;
  action: 'accept' | 'decline' | 'cancel' | 'missed' | 'busy' | 'end';
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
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

    const body: CallRespondPayload = await req.json();
    const { callId, action } = body;

    if (!callId || !action) {
      return new Response(JSON.stringify({ error: 'callId and action are required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: callRow, error: fetchError } = await supabaseAdmin
      .from('calls')
      .select('*')
      .eq('id', callId)
      .single();

    if (fetchError || !callRow) {
      return new Response(JSON.stringify({ error: 'Call not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (callRow.caller_id !== user.id && callRow.callee_id !== user.id) {
      return new Response(JSON.stringify({ error: 'Not a participant of this call' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'accept') {
      const answeredAt = new Date().toISOString();
      const { data: updated, error: updErr } = await supabaseAdmin
        .from('calls')
        .update({ status: 'accepted', answered_at: answeredAt })
        .eq('id', callId)
        .select()
        .single();

      if (updErr) throw updErr;
      const iceServers = await generateIceServers(user.id);

      return new Response(
        JSON.stringify({ success: true, call: updated, iceServers }),
        {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    // Terminal state transition
    const statusMap: Record<string, string> = {
      decline: 'declined',
      cancel: 'cancelled',
      missed: 'missed',
      busy: 'busy',
      end: 'ended',
    };

    const finalStatus = statusMap[action] || 'ended';
    const endedAt = new Date();
    const durationSeconds = callRow.answered_at
      ? Math.max(0, Math.round((endedAt.getTime() - new Date(callRow.answered_at).getTime()) / 1000))
      : 0;

    const { data: updated, error: updErr } = await supabaseAdmin
      .from('calls')
      .update({
        status: finalStatus,
        ended_at: endedAt.toISOString(),
        duration_seconds: durationSeconds,
        end_reason: action,
      })
      .eq('id', callId)
      .select()
      .single();

    if (updErr) throw updErr;

    // Best-effort: log a call summary message into the direct chat between caller and callee
    try {
      const { data: callerChats } = await supabaseAdmin
        .from('chat_members')
        .select('chat_id')
        .eq('user_id', callRow.caller_id);

      const chatIds = (callerChats || []).map((c: any) => c.chat_id);
      if (chatIds.length > 0) {
        const { data: shared } = await supabaseAdmin
          .from('chat_members')
          .select('chat_id')
          .eq('user_id', callRow.callee_id)
          .in('chat_id', chatIds)
          .limit(1);

        if (shared && shared.length > 0) {
          const icon = callRow.call_type === 'video' ? '📹' : '📞';
          const label = callRow.call_type === 'video' ? 'Video call' : 'Voice call';
          const summary =
            durationSeconds > 0
              ? `${icon} ${label} • ${formatDuration(durationSeconds)}`
              : finalStatus === 'missed'
              ? `${icon} Missed ${label.toLowerCase()}`
              : finalStatus === 'declined'
              ? `${icon} Declined ${label.toLowerCase()}`
              : `${icon} Cancelled ${label.toLowerCase()}`;

          await supabaseAdmin.from('messages').insert({
            chat_id: shared[0].chat_id,
            sender_id: callRow.caller_id,
            content: summary,
            is_read: false,
          });
        }
      }
    } catch (logErr) {
      console.warn('[call-respond] Call log insert failed (non-fatal):', logErr);
    }

    return new Response(
      JSON.stringify({ success: true, call: updated }),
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
