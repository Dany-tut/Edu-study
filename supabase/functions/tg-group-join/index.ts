import { tgImage } from '../_shared/tgImages.ts';
// tg-group-join — ученик открыл бота по ссылке группы, вошёл в Искру внутри
// Telegram (мини-апп) и нажал «Подключить». verify_jwt=true: кто вошёл, знаем
// по JWT; какой это Telegram-аккаунт — по initData, подписанному Telegram
// токеном бота (проверка HMAC ниже). Без обеих половин ничего не подключаем.
// Связку пишет tg_group_join (service_role), затем бот присылает «готово».
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
async function hmac(key: ArrayBuffer | Uint8Array, data: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey("raw", new Uint8Array(key).buffer, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", k, enc.encode(data));
}

/** Проверка initData мини-аппа: https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app */
export async function verifyInitData(initData: string, botToken: string, maxAgeSec = 86400): Promise<Record<string, any> | null> {
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;
  params.delete("hash");
  const check = [...params.entries()].map(([k, v]) => `${k}=${v}`).sort().join("\n");
  const secret = await hmac(enc.encode("WebAppData"), botToken);
  if (hex(await hmac(secret, check)) !== hash.toLowerCase()) return null;
  const at = Number(params.get("auth_date") ?? 0);
  if (!at || Date.now() / 1000 - at > maxAgeSec) return null;
  try { return JSON.parse(params.get("user") ?? "null"); } catch { return null; }
}

async function tg(token: string, method: string, body: unknown) {
  try { return await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); } catch { return null; }
}

if (import.meta.main) Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN");
  if (!token) return json({ error: "not_configured" }, 503);
  let body: Record<string, unknown> = {}; try { body = await req.json(); } catch { /* пусто */ }
  const link = String(body.token ?? "");
  if (!/^g_[0-9a-f]{24}$/.test(link)) return json({ error: "bad_request" }, 400);
  const tgUser = await verifyInitData(String(body.initData ?? ""), token);
  if (!tgUser?.id) return json({ error: "telegram" }, 403);

  const url = Deno.env.get("SUPABASE_URL")!;
  const user = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const { data: auth } = await user.auth.getUser();
  if (!auth?.user) return json({ error: "auth" }, 401);

  const sb = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  // В личном чате с ботом chat_id совпадает с id пользователя Telegram.
  const { data, error } = await sb.rpc("tg_group_join", {
    p_token: link, p_uid: auth.user.id, p_chat: Number(tgUser.id),
    p_username: tgUser.username ?? null, p_first_name: tgUser.first_name ?? null,
  });
  if (error) return json({ error: "server" }, 500);
  const res = String(data ?? "");
  if (res.startsWith("error:")) return json({ error: res.slice(6) }, 409);

  const img = (Deno.env.get("TG_IMAGE_BASE") ?? "https://edu-study-app.vercel.app").replace(/\/$/, "");
  const app = (Deno.env.get("TG_LINK_BASE") ?? "https://iskra-study.ru").replace(/\/$/, "");
  const caption = `<b>${res.replace(/[<>&]/g, "")}, готово!</b>\nСюда будут приходить задания, оценки и уроки — одна карточка на каждое дело, без спама. Ночью тихо.\n\nЧто присылать, настраивается в Искре: Профиль → Настройки. Отключиться — /stop`;
  const markup = { inline_keyboard: [[{ text: "Открыть Искру", url: `${app}/?open=home` }]] };
  const sent = await tg(token, "sendPhoto", { chat_id: tgUser.id, photo: tgImage(img, 'welcome'), caption, parse_mode: "HTML", reply_markup: markup });
  if (!sent || !sent.ok) await tg(token, "sendMessage", { chat_id: tgUser.id, text: caption, parse_mode: "HTML", reply_markup: markup });
  return json({ ok: true, name: res });
});
