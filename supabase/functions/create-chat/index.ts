import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.8';
import { corsHeaders } from '../_shared/cors.ts';

interface CreateChatPayload {
  recipientId: string;
  isGroup?: boolean;
  name?: string;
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

    const supabaseClient = createClient(supabaseUrl, supabaseServiceKey);
    const token = authHeader.replace('Bearer ', '');
    const {
      data: { user },
      error: userError,
    } = await supabaseClient.auth.getUser(token);

    if (userError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized user token' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const payload: CreateChatPayload = await req.json();
    const { recipientId, isGroup = false, name } = payload;

    if (!recipientId) {
      return new Response(JSON.stringify({ error: 'recipientId is required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Check if 1-on-1 chat already exists
    if (!isGroup) {
      const { data: myMemberships } = await supabaseClient
        .from('chat_members')
        .select('chat_id')
        .eq('user_id', user.id);

      const myChatIds = myMemberships?.map((m) => m.chat_id) || [];

      if (myChatIds.length > 0) {
        const { data: commonMemberships } = await supabaseClient
          .from('chat_members')
          .select('chat_id')
          .eq('user_id', recipientId)
          .in('chat_id', myChatIds)
          .limit(1);

        if (commonMemberships && commonMemberships.length > 0) {
          const existingChatId = commonMemberships[0].chat_id;
          const { data: existingChat } = await supabaseClient
            .from('chats')
            .select('*, members:chat_members(user:profiles(*))')
            .eq('id', existingChatId)
            .single();

          return new Response(JSON.stringify({ success: true, chat: existingChat, isExisting: true }), {
            status: 200,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
      }
    }

    // Create new chat
    const { data: newChat, error: chatError } = await supabaseClient
      .from('chats')
      .insert({
        is_group: isGroup,
        name: name || null,
      })
      .select()
      .single();

    if (chatError) throw chatError;

    // Add members
    await supabaseClient.from('chat_members').insert([
      { chat_id: newChat.id, user_id: user.id },
      { chat_id: newChat.id, user_id: recipientId },
    ]);

    const { data: fullChat } = await supabaseClient
      .from('chats')
      .select('*, members:chat_members(user:profiles(*))')
      .eq('id', newChat.id)
      .single();

    return new Response(JSON.stringify({ success: true, chat: fullChat, isExisting: false }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message || 'Internal error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
