import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.8';
import { corsHeaders } from '../_shared/cors.ts';

interface SendMessagePayload {
  chatId?: string;
  recipientId?: string;
  content: string;
  mediaUrl?: string;
}

serve(async (req: Request) => {
  // Handle CORS preflight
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

    // Client with user's JWT to verify auth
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

    const payload: SendMessagePayload = await req.json();
    const { recipientId, content, mediaUrl } = payload;
    let chatId = payload.chatId;

    if (!content && !mediaUrl) {
      return new Response(JSON.stringify({ error: 'Message content or media is required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // If no chatId provided but recipientId is given, resolve or create the 1-on-1 chat
    if (!chatId && recipientId) {
      // Look for existing common chat
      const { data: myChats } = await supabaseClient
        .from('chat_members')
        .select('chat_id')
        .eq('user_id', user.id);

      const myChatIds = myChats?.map((c) => c.chat_id) || [];

      if (myChatIds.length > 0) {
        const { data: recipientMatch } = await supabaseClient
          .from('chat_members')
          .select('chat_id')
          .eq('user_id', recipientId)
          .in('chat_id', myChatIds)
          .limit(1);

        if (recipientMatch && recipientMatch.length > 0) {
          chatId = recipientMatch[0].chat_id;
        }
      }

      // If still no common chat, create new chat and members
      if (!chatId) {
        const { data: newChat, error: chatError } = await supabaseClient
          .from('chats')
          .insert({ is_group: false })
          .select()
          .single();

        if (chatError) throw chatError;
        chatId = newChat.id;

        await supabaseClient.from('chat_members').insert([
          { chat_id: chatId, user_id: user.id },
          { chat_id: chatId, user_id: recipientId },
        ]);
      }
    }

    if (!chatId) {
      return new Response(JSON.stringify({ error: 'Could not resolve valid chat_id' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // VAPT-02: Verify sender is a member of chatId before inserting with service_role
    const { data: membership } = await supabaseClient
      .from('chat_members')
      .select('chat_id')
      .eq('chat_id', chatId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (!membership) {
      return new Response(JSON.stringify({ error: 'Forbidden: you are not a member of this chat' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Insert the new message
    const { data: message, error: messageError } = await supabaseClient
      .from('messages')
      .insert({
        chat_id: chatId,
        sender_id: user.id,
        content: content.trim(),
        media_url: mediaUrl || null,
        is_read: false,
      })
      .select('*, sender:profiles(*)')
      .single();

    if (messageError) throw messageError;

    // Update conversation timestamp
    await supabaseClient
      .from('chats')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', chatId);

    return new Response(JSON.stringify({ success: true, message, chatId }), {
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
