// testly-tg — учитель в Тестли пишет ученику Искры: сообщение уходит ботом Искры
// живой карточкой Искры (tg_outbox, event 'teacher'; доставляет tg-notify).
//
// Зовёт сервер Тестли (функция telegram), не браузер. verify_jwt=false; защита —
// заголовок x-iskra-secret = TESTLY_ISKRA_SECRET (тот же секрет моста, что у testly-bridge).
// key — ученик: 'iskra:<auth id>'; email — почта учителя в Искре (подключение Тестли).
//
//   state   { key, email }                                       → { student, linked, blocked, bot }
//   preview { kind, title, body }                                → { image, caption, buttons }   как увидит ученик
//   send    { key, email, testId, messageId, kind, title, body } → { state: queued|unlinked|blocked|no_student }
//   invite  { key, email }                                       → { url, expires }               ссылка в бот Искры
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { buildCard, type Row } from '../tg-notify/card.ts';
import { tgImage } from '../_shared/tgImages.ts';

const json = (b: unknown, status = 200) => Response.json(b, { status });
const KINDS = new Set(['result', 'progress', 'question']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let botName: string | null = null;

function same(a: string, b: string) {
  if (!a || a.length !== b.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}
const authOf = (key: unknown) => {
  const m = /^iskra:([0-9a-f-]{36})$/i.exec(String(key ?? ''));
  return m && UUID.test(m[1]) ? m[1].toLowerCase() : null;
};
const email = (v: unknown) => (typeof v === 'string' && v.includes('@') ? v.slice(0, 320) : null);
const text = (v: unknown, n: number) => String(v ?? '').slice(0, n);

async function bot(token: string) {
  if (!botName) {
    const me = await fetch(`https://api.telegram.org/bot${token}/getMe`).then((r) => r.json()).catch(() => null);
    botName = me?.result?.username ?? null;
  }
  return botName;
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const secret = Deno.env.get('TESTLY_ISKRA_SECRET') ?? '';
  if (!secret || !same(req.headers.get('x-iskra-secret') ?? '', secret)) return json({ error: 'forbidden' }, 403);
  const token = Deno.env.get('TELEGRAM_BOT_TOKEN');
  if (!token) return json({ error: 'not_configured' }, 503);
  const app = (Deno.env.get('TG_LINK_BASE') ?? 'https://iskra-study.ru').replace(/\/$/, '');
  const images = (Deno.env.get('TG_IMAGE_BASE') ?? 'https://edu-study-app.vercel.app').replace(/\/$/, '');
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  try {
    if (body.action === 'preview') {
      const kind = String(body.kind);
      if (!KINDS.has(kind)) return json({ error: 'bad_kind' }, 400);
      const row: Row = {
        id: '00000000-0000-0000-0000-000000000000', student_id: '', chat_id: 0, event: 'teacher', entity_key: null,
        homework_id: null, lesson_ref: kind === 'progress' ? null : 'preview', title: text(body.title, 200), body: text(body.body, 900),
        link: { kind, testlyMessageId: '00000000-0000-0000-0000-000000000000' },
        card_message_id: null, card_sent_at: null, card_has_photo: null, card_state: null, sounds_today: 0,
      };
      const card = buildCard(row, app, new Date());
      return json({ image: tgImage(images, card.image), caption: card.caption, buttons: card.buttons.flat().map((b) => b.text) });
    }
    const auth = authOf(body.key);
    if (!auth) return json({ error: 'bad_key' }, 400);
    const teacher = email(body.email);
    if (body.action === 'state') {
      const { data, error } = await db.rpc('tg_testly_state', { p_auth: auth, p_email: teacher });
      if (error) throw error;
      return json({ ...(data as Record<string, unknown>), bot: await bot(token) });
    }
    if (body.action === 'send') {
      const kind = String(body.kind);
      if (!KINDS.has(kind) || !UUID.test(String(body.messageId ?? ''))) return json({ error: 'bad_request' }, 400);
      const { data, error } = await db.rpc('tg_testly_message', {
        p_auth: auth, p_email: teacher, p_test: text(body.testId, 64), p_msg: String(body.messageId),
        p_kind: kind, p_title: text(body.title, 200), p_body: text(body.body, 900),
      });
      if (error) throw error;
      return json(data);
    }
    if (body.action === 'invite') {
      const { data, error } = await db.rpc('tg_testly_invite', { p_auth: auth, p_email: teacher });
      if (error) throw error;
      const r = data as { code?: string; expires?: string; error?: string };
      if (!r.code) return json({ error: r.error ?? 'no_student' }, 404);
      const name = await bot(token);
      if (!name) return json({ error: 'bot_unavailable' }, 502);
      return json({ url: `https://t.me/${name}?start=${r.code}`, expires: r.expires });
    }
    return json({ error: 'bad_action' }, 400);
  } catch (e) {
    console.error('testly-tg', e);
    return json({ error: 'server' }, 500);
  }
});
