// Authenticated cron; one leased delivery per chat, shared by all course cards.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { buildCard, type Row } from './card.ts';
import { deliverCard, deletePreviousCard, soundAllowed, DeliveryError, type Telegram } from './deliver.ts';
import { configureProfile } from './profile.ts';
import { tgImage } from '../_shared/tgImages.ts';
Deno.serve(async (req: Request) => {
  const secret = Deno.env.get('REMINDERS_CRON_SECRET');
  if (!secret || req.headers.get('x-reminders-secret') !== secret) return new Response('forbidden', { status: 403 });
  const token = Deno.env.get('TELEGRAM_BOT_TOKEN');
  if (!token) return Response.json({ error: 'not_configured' }, { status: 503 });
  const app = (Deno.env.get('TG_LINK_BASE') ?? 'https://iskra-study.ru').replace(/\/$/, '');
  const images = (Deno.env.get('TG_IMAGE_BASE') ?? 'https://edu-study-app.vercel.app').replace(/\/$/, '');
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const tg: Telegram = async (method, body) => {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
    });
    return { status: res.status, json: await res.json().catch(() => ({ ok: false, error_code: 502 })) };
  };
  const command = await req.json().catch(() => ({}));
  if (command.configure_bot === true) {
    try { return Response.json(await configureProfile(tg)); }
    catch { return Response.json({ error: 'profile_update_failed' }, { status: 502 }); }
  }
  const { data, error } = await sb.rpc('tg_notify_claim', { p_limit: 30 });
  if (error) return Response.json({ error: 'claim_failed' }, { status: 500 });
  let sent = 0, failed = 0, skipped = 0;
  for (const row of (data ?? []) as Row[]) {
    const { data: ready, error: readyError } = await sb.rpc('tg_notify_ready', { p_id: row.id, p_chat: row.chat_id });
    if (readyError) return Response.json({ error: 'preflight_failed', sent }, { status: 500 });
    if (!ready) { skipped++; continue; }
    const now = new Date();
    const sound = soundAllowed(row, row.sounds_today ?? 0, now);
    let receipt: Awaited<ReturnType<typeof deliverCard>>;
    try {
      const image = buildCard(row, app, now).image;
      receipt = await deliverCard(row, tg, app, tgImage(images, image), sound, now);
    } catch (error) {
      failed++;
      const result = error instanceof DeliveryError ? error.result
        : { error: 'network', blocked: false, retry: true, retryAfter: 120 };
      const marked = await sb.rpc('tg_notify_finish', {
        p_id: row.id, p_chat: row.chat_id, p_ok: false, p_error: result.error,
        p_blocked: result.blocked, p_retry: result.retry, p_retry_after: result.retryAfter ?? 120,
      });
      if (marked.error) return Response.json({ error: 'mark_failed', sent }, { status: 500 });
      continue;
    }
    // Never retry a successful Telegram send immediately because its DB acknowledgement failed.
    const marked = await sb.rpc('tg_notify_finish', {
      p_id: row.id, p_chat: row.chat_id, p_ok: true,
      p_message_id: receipt.messageId, p_has_photo: receipt.hasPhoto, p_sound: receipt.sound,
    });
    if (marked.error || marked.data !== true) return Response.json({ error: 'mark_failed', sent }, { status: 500 });
    sent++;

    await new Promise(resolve => setTimeout(resolve, 40));
  }
  const pending = await sb.rpc('tg_notify_retire_claim', { p_limit: 30 });
  if (pending.error) return Response.json({ error: 'retire_claim_failed', sent }, { status: 500 });
  let retired = 0;
  for (const old of pending.data ?? []) {
    let result: { ok: boolean; error?: string; retry?: boolean; retryAfter?: number } = { ok: true };
    try { await deletePreviousCard(old.chat_id, old.message_id, tg); }
    catch (error) { result = error instanceof DeliveryError ? error.result : { ok: false, error: 'network', retry: true, retryAfter: 120 }; }
    const marked = await sb.rpc('tg_notify_retire_mark', { p_id: old.id, p_attempt: old.attempt,
      p_ok: result.ok, p_error: result.error ?? null, p_retry: result.retry ?? false, p_retry_after: result.retryAfter ?? 120 });
    if (marked.error) return Response.json({ error: 'retire_mark_failed', sent, retired }, { status: 500 });
    if (result.ok) retired++;
  }
  return Response.json({ sent, failed, skipped, retired });
});
