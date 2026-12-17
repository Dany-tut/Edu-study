// Канал отчётов Taskly со стороны Искры. Контракт — Taskly/server/HUB.md,
// таблицы и права — миграция 20261217105750_taskly_hub.sql. verify_jwt=false:
// у функции три входа, все POST, каждый со своей проверкой:
//   1) крон taskly-dispatch (x-reminders-secret) — { action: 'dispatch' }: отправить очередь;
//   2) сервер Taskly (Authorization: Bearer <ключ продукта>) — claim { code, link };
//   3) кабинет (JWT ученика или учителя) — { action: 'link' | 'unlink', role }.
// Секреты функций: TASKLY_HUB_KEY (тот же ключ, что в HUB_SOURCES.iskra.key на сервере
// Taskly), TASKLY_HUB_URL — адрес сервера Taskly, если не прод.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2';
import {
  connectUrl, HUB_KEY, HUB_ROLE_TITLE, HUB_TYPES, hubClose, hubReady, hubSend, rowEvent, sameSecret,
  type HubRole, type OutRow,
} from '../_shared/taskly.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const CODE = /^[A-Za-z0-9_-]{6,64}$/;
const LINK = /^[A-Za-z0-9_-]{8,64}$/;
const isRole = (v: unknown): v is HubRole => v === 'student' || v === 'teacher';

const admin = () => createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

/** Очередь → POST /hub/in; затем досылаем серверу Taskly отключения, о которых он ещё не знает. */
async function dispatch(): Promise<Response> {
  if (!hubReady()) return json({ error: 'not_configured' }, 503);
  const sb = admin();
  const app = (Deno.env.get('TG_LINK_BASE') ?? 'https://iskra-study.ru').replace(/\/$/, '');
  const { data, error } = await sb.rpc('taskly_outbox_claim', { p_limit: 40 });
  if (error) return json({ error: 'claim_failed' }, 500);
  const count = { ok: 0, closed: 0, failed: 0 };
  for (const row of (data ?? []) as OutRow[]) {
    const result = await hubSend(row.hub_link, rowEvent(app, row));
    count[result]++;
    const marked = await sb.rpc('taskly_outbox_mark', { p_id: row.id, p_result: result });
    if (marked.error) return json({ error: 'mark_failed', ...count }, 500);
  }
  let closed = 0;
  const pending = await sb.rpc('taskly_close_pending', { p_limit: 20 });
  for (const link of (pending.data ?? []) as string[]) {
    if (await hubClose(link)) { await sb.rpc('taskly_closed', { p_link: link }); closed++; }
  }
  return json({ sent: count.ok, failed: count.failed, closed_by_taskly: count.closed, closed });
}

/** claim от сервера Taskly: проверить и погасить код, сохранить подключение, сказать, чей аккаунт. */
async function claim(body: Record<string, unknown>): Promise<Response> {
  const code = typeof body.code === 'string' ? body.code : '';
  const link = typeof body.link === 'string' ? body.link : '';
  if (!LINK.test(link)) return json({ error: 'bad_link' }, 400);
  if (!CODE.test(code)) return json({ error: 'bad_code' }, 404);
  const { data, error } = await admin().rpc('taskly_claim', { p_code: code, p_link: link });
  if (error) return json({ error: 'server' }, 500);
  const who = data as { account: string; role: HubRole; replaces: string | null } | null;
  if (!who || !isRole(who.role)) return json({ error: 'bad_code' }, 404);
  return json({
    account: who.account, role: HUB_ROLE_TITLE[who.role], types: HUB_TYPES[who.role],
    // прежнее подключение этого аккаунта: сервер Taskly закроет его у себя
    ...(who.replaces && who.replaces !== link ? { replaces: who.replaces } : {}),
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  try {
    const body = await req.json().catch(() => ({})) as Record<string, unknown>;

    // 1) крон
    const cron = Deno.env.get('REMINDERS_CRON_SECRET') ?? '';
    const given = req.headers.get('x-reminders-secret');
    if (given !== null) return cron && sameSecret(given, cron) ? await dispatch() : json({ error: 'forbidden' }, 403);

    // 2) сервер Taskly
    const authorization = req.headers.get('Authorization') ?? '';
    const token = authorization.replace(/^Bearer\s+/i, '');
    if (hubReady() && sameSecret(token, HUB_KEY)) return await claim(body);

    // 3) кабинет: права проверяют функции базы под JWT пользователя
    if (!token || typeof body.code === 'string') return json({ error: 'unauthorized' }, 401);
    if (!isRole(body.role)) return json({ error: 'bad_request' }, 400);
    const user = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authorization } }, auth: { persistSession: false },
    });
    if (body.action === 'link') {
      if (!hubReady()) return json({ error: 'not_configured' }, 503);
      const { data, error } = await user.rpc('taskly_my_link_create', { p_role: body.role });
      const row = Array.isArray(data) ? data[0] : data;
      if (error || !row?.code) return json({ error: 'forbidden' }, 403);
      return json({ url: connectUrl(row.code), expires_at: row.expires_at });
    }
    if (body.action === 'unlink') {
      // Сначала перестаём слать сами, потом говорим Taskly. Не ответил — крон повторит.
      const { data, error } = await user.rpc('taskly_my_unlink', { p_role: body.role });
      if (error) return json({ error: 'forbidden' }, 403);
      if (hubReady()) {
        const sb = admin();
        for (const link of (data ?? []) as string[]) if (await hubClose(link)) await sb.rpc('taskly_closed', { p_link: link });
      }
      return json({ ok: true });
    }
    return json({ error: 'bad_action' }, 400);
  } catch (e) {
    console.error('taskly', e instanceof Error ? e.name : 'error');
    return json({ error: 'server' }, 500);
  }
});
