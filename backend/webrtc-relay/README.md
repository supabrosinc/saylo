# Saylo Self-Hosted WebRTC Calling Backend (Telegram / ICQ Style)

This setup gives Saylo **100% self-hosted voice & video calling** with **zero per-minute Agora/Twilio fees**.

## Architecture
1. **Call Allocation & State (`supabase/functions/call-alloc` + `call-respond`)**
   - Persists every call in Postgres (`calls` table) with RLS.
   - Checks `blocked_users` and `busy` state before ringing.
   - Issues time-limited HMAC-SHA1 TURN credentials (`use-auth-secret`) for your `coturn` relay.
   - Logs finished/missed calls directly into the chat history.
   - Sends high-priority Expo Push notifications to wake backgrounded devices.
2. **Real-Time Signaling (`src/services/call-signaling-service.ts`)**
   - Exchanges WebRTC SDP `offer`, `answer`, and `ice-candidate` messages over Supabase Realtime Broadcast.
3. **Self-Hosted Media Relay (`coturn`)**
   - Relays encrypted DTLS-SRTP audio/video when peers are behind strict mobile carrier NATs or firewalls.

## Deploy Your `coturn` Relay (5 Minutes on any \$5 VPS)

1. Edit `turnserver.conf`:
   - Set `realm` and `server-name` to your domain (e.g. `turn.yourdomain.com`).
   - Generate a secret: `openssl rand -hex 32` and put it in `static-auth-secret`.
2. Open firewall ports on your VPS:
   - `3478/udp`, `3478/tcp` (STUN/TURN)
   - `5349/tcp` (TURNS / TLS)
   - `49152-65535/udp` (media relay)
3. Start coturn:
   ```bash
   docker compose up -d
   ```
4. Set Supabase Edge Function secrets and deploy:
   ```bash
   supabase db push
   supabase secrets set TURN_SERVER_URLS="turn:turn.yourdomain.com:3478?transport=udp,turn:turn.yourdomain.com:3478?transport=tcp"
   supabase secrets set TURN_AUTH_SECRET="YOUR_SAME_SECRET"
   supabase functions deploy call-alloc
   supabase functions deploy call-respond
   ```

> **Note:** Even before you deploy `coturn` or the Edge Functions, Saylo falls back to public STUN servers (`stun.l.google.com` & `stun.cloudflare.com`) and Supabase Realtime signaling so you can test P2P calls immediately on Wi-Fi/Web!
