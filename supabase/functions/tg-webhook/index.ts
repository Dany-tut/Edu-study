import { handleClassComposeCommand } from '../_shared/tgClassCompose.ts';
import { showDebts } from '../_shared/tgDebts.ts';
import { handleClassCallback, handleClassReply } from '../_shared/tgClassConversation.ts';
import { handleStudentConversation } from '../_shared/tgStudentConversation.ts';
import { tgImage } from '../_shared/tgImages.ts';
import { handleTestlyCallback, isTestlyCallback } from '../_shared/tgTestly.ts';
// tg-webhook — принимает апдейты от Telegram и пишет входящие в tg_threads/tg_messages.
// verify_jwt=false; защита — секретный токен в заголовке X-Telegram-Bot-Api-Secret-Token.
//
// Уведомления ученикам: «/start <код>» по ссылке из карточки ученика (учитель)
// или из «Профиль → Настройки» (сам ученик) связывает чат с учеником
// (tg_link_claim) и присылает приветствие; «/stop» отвязывает. Кнопки карточек
// («Напомнить в 18:00», «Позже») — callback_query → tg_snooze. «/start g_<токен>»
// — ссылка группы: кнопка мини-аппа «Войти в Искру» (подключает tg-group-join).
// Код в журнал диалогов не пишется.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { handleParentCommand } from "../_shared/parentLink.ts";
const START = /^\/start(?:@\w+)?\s+([0-9a-f]{32})\s*$/i;
const STOP = /^\/stop(?:@\w+)?\s*$/i;
const GROUP = /^\/start(?:@\w+)?\s+(g_[0-9a-f]{24})\s*$/i;
async function tg(method: string, body: unknown): Promise<Response | null> {
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN");
  if (!token) return null;
  try { return await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); } catch { return null; /* ответ бота не важнее записи */ }
}
async function reply(chatId: number, text: string) { await tg("sendMessage", { chat_id: chatId, text }); }
// Приветствие с Огоньком (обложка welcome); если картинка не дошла — текстом.
async function welcome(chatId: number, name: string) {
  const img = (Deno.env.get("TG_IMAGE_BASE") ?? "https://edu-study-app.vercel.app").replace(/\/$/, "");
  const app = (Deno.env.get("TG_LINK_BASE") ?? "https://iskra-study.ru").replace(/\/$/, "");
  const caption = `<b>${name.replace(/[<>&]/g, "")}, готово!</b>\nСюда будут приходить задания, оценки и\u00a0уроки — одна карточка на\u00a0каждое дело, без спама.\n\nЧто присылать, настраивается в\u00a0Искре: Профиль → Настройки. Отключиться — /stop`;
  const markup = { inline_keyboard: [[{ text: "Открыть Искру", url: `${app}/?open=home` }]] };
  const res = await tg("sendPhoto", { chat_id: chatId, photo: tgImage(img, 'welcome'), caption, parse_mode: "HTML", reply_markup: markup });
  if (!res || !res.ok) await tg("sendMessage", { chat_id: chatId, text: caption, parse_mode: "HTML", reply_markup: markup });
}
// Ссылка группы от учителя: бот не знает, кто это, — просим войти в Искру
// внутри Telegram (мини-апп); подключит tg-group-join после входа.
async function groupInvite(chatId: number, token: string, group: string | null) {
  if (!group) { await reply(chatId, "Ссылка устарела. Попроси у преподавателя новую."); return; }
  const img = (Deno.env.get("TG_IMAGE_BASE") ?? "https://edu-study-app.vercel.app").replace(/\/$/, "");
  const app = (Deno.env.get("TG_LINK_BASE") ?? "https://iskra-study.ru").replace(/\/$/, "");
  const caption = `<b>Привет! Это Искра.</b>\n${group === "ученики преподавателя" ? "Твой преподаватель присылает" : `Группа «${group.replace(/[<>&]/g, "")}» получает`} здесь задания, оценки и\u00a0напоминания.\n\nЧтобы бот знал, кто ты, войди в\u00a0Искру — это займёт полминуты.`;
  const markup = { inline_keyboard: [[{ text: "Войти в Искру", web_app: { url: `${app}/?tgjoin=${token}` } }]] };
  const res = await tg("sendPhoto", { chat_id: chatId, photo: tgImage(img, 'welcome'), caption, parse_mode: "HTML", reply_markup: markup });
  if (!res || !res.ok) await tg("sendMessage", { chat_id: chatId, text: caption, parse_mode: "HTML", reply_markup: markup });
}
// Real Telegram sticker. A missing asset leaves the warm text reply in place.
async function sendStudentSticker(chatId: number): Promise<boolean> {
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN");
  if (!token) return false;
  const origin = (Deno.env.get("TG_IMAGE_BASE") ?? "https://edu-study-app.vercel.app").replace(/\/$/, "");
  try {
    const asset = await fetch(origin + "/telegram/ogonek-heart-sticker.webp", { signal: AbortSignal.timeout(5000) });
    if (!asset.ok || !asset.headers.get("content-type")?.startsWith("image/webp")) return false;
    const sticker = await asset.blob();
    if (sticker.size > 512_000) return false;
    const data = new FormData();
    data.set("chat_id", String(chatId));
    data.set("disable_notification", "true");
    data.set("sticker", sticker, "ogonek.webp");
    const sent = await fetch(`https://api.telegram.org/bot${token}/sendSticker`, {method:"POST",body:data,signal:AbortSignal.timeout(5000)});
    return sent.ok;
  } catch { return false; }
}
const SNOOZE = /^(r18|rl)\|(.{1,60})$/;
Deno.serve(async (req: Request) => {
  const secret = Deno.env.get("TELEGRAM_WEBHOOK_SECRET");
  if (!secret || req.headers.get("x-telegram-bot-api-secret-token") !== secret) return new Response("forbidden", { status: 403 });
  let update: Record<string, any> = {}; try { update = await req.json(); } catch { return new Response("ok"); }
  // Кнопки карточек: «Напомнить в 18:00» / «Позже» (tg-notify).
  const cb = update.callback_query;
  if (cb) {
    // «👍 Прочитано» в сообщении учителя из Тестли.
    if (isTestlyCallback(cb.data)) {
      const db = createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
      await handleTestlyCallback(cb,db,tg);
      return new Response('ok');
    }
    if (String(cb.data ?? '').startsWith('cq|')) {
      const db = createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
      await handleClassCallback(cb,db,tg);
      return new Response('ok');
    }
    const debtPage = /^debts:(\d{1,6})$/.exec(String(cb.data ?? ''));
    if (debtPage) {
      const chat = cb.message?.chat;
      const valid = chat?.type === 'private' && chat.id > 0 && cb.from?.id === chat.id;
      await tg('answerCallbackQuery', {callback_query_id:cb.id, text:valid?'Загружаю актуальные долги':'Открой личный чат с ботом'});
      if (valid) {
        const db = createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
        await showDebts(db,tg,chat.id,Number(debtPage[1]),cb.message.message_id);
      }
      return new Response('ok');
    }
    if (String(cb.data ?? "").startsWith("sc|")) {
      const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
      if (!await handleStudentConversation(update.update_id, db, tg, sendStudentSticker, undefined, cb)) {
        await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "Кнопка устарела" });
      }
      return new Response("ok");
    }
    const m = SNOOZE.exec(String(cb.data ?? ""));
    const chatId = cb.message?.chat?.id;
    let answer = "Кнопка устарела";
    if (m && chatId > 0 && cb.message?.chat?.type === "private" && cb.from?.id === chatId) {
      const sbc = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
      const { data } = await sbc.rpc("tg_snooze", { p_chat: chatId, p_entity: m[2], p_mode: m[1] === "r18" ? "18" : "later" });
      if (typeof data === "string") answer = data;
    }
    await tg("answerCallbackQuery", { callback_query_id: cb.id, text: answer });
    return new Response("ok");
  }
  const msg = update.message ?? update.edited_message; const chat = msg?.chat;
  if (!msg || !chat) return new Response("ok");
  let text: string = (msg.text ?? msg.caption ?? "[вложение]").toString().slice(0, 4000);
  if (await handleClassComposeCommand(update,tg,Deno.env.get('TG_LINK_BASE')??'https://iskra-study.ru')) return new Response('ok');
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  if (update.message && (/^\/(debts|summary)(?:@\w+)?\s*$/i.test(text.trim()) || text.trim() === 'Мои долги')) {
    if (chat.type === 'private' && chat.id > 0 && msg.from?.id === chat.id) await showDebts(sb,tg,chat.id);
    return new Response('ok'); // Never disclose personal work to a group or the support inbox.
  }
  const classStart = update.message && ['group','supergroup'].includes(chat.type) ? /^\/start(?:@\w+)?\s+(c_[0-9a-f]{32})$/i.exec(text.trim()) : null;
  if (classStart) {
    // No class message is sent during connection. Teacher must approve the target in Iskra.
    await sb.rpc('tg_class_capture', { p_token: classStart[1].toLowerCase(), p_chat: chat.id, p_title: String(chat.title ?? 'Telegram') });
    return new Response('ok');
  }
  if (chat.type !== 'private') {
    // Class discussion stays in its group, never in the personal support inbox.
    if (update.message && ['group','supergroup'].includes(chat.type))
      await handleClassReply(msg,sb,tg,(Deno.env.get('TG_LINK_BASE')??'https://iskra-study.ru'));
    return new Response('ok');
  }
  const teacherStart = update.message && chat.type === "private" ? /^\/start\s+t_([a-f0-9]{32})$/i.exec(text.trim()) : null;
  if (teacherStart) {
    const { data } = await sb.rpc("teacher_lesson_telegram_claim", { p_code: teacherStart[1].toLowerCase(), p_chat: chat.id });
    await reply(chat.id, data
      ? "Готово. Утром пришлю список уроков на сегодня, вечером — на завтра."
      : "Ссылка устарела. Возьмите новую в виджете «Подготовка к урокам» в Искре.");
    return new Response("ok");
  }
  const group = update.message && chat.type === "private" ? GROUP.exec(text.trim()) : null;
  if (group) {
    const token = group[1].toLowerCase();
    const { data: name } = await sb.rpc("tg_group_peek", { p_token: token });
    await groupInvite(chat.id, token, typeof name === "string" ? name : null);
    text = name ? "/start · ссылка группы" : "/start · ссылка группы устарела";
  }
  // /stop гасит подписки чата.
  if (update.message && STOP.test(text.trim())) {
    const [{ data: p }, { data: s }, { data: teacher }] = await Promise.all([
      sb.rpc("parent_contact_stop_chat", { p_chat: chat.id }),
      sb.rpc("tg_unlink_chat", { p_chat: chat.id }),
      sb.rpc("teacher_lesson_telegram_stop", { p_chat: chat.id }),
    ]);
    const parent = Number(p) > 0, student = Number(s) > 0;
    if (teacher) await reply(chat.id, "Сводки преподавателю отключены.");
    if (parent || student) {
      await reply(chat.id, parent && student
        ? "Готово: отчёты и напоминания больше не придут. Чтобы подключиться снова, попросите новую ссылку."
        : parent
          ? "Готово: отчёты больше не придут. Чтобы подключиться снова, попросите у преподавателя новую ссылку."
          : "Уведомления отключены. Подключить снова можно в Искре: Профиль → Настройки.");
    }
    // Команда родителя в обращения не пишется; ученика — пишется, как раньше.
    if ((parent || teacher) && !student) return new Response("ok");
  } else if (!group && await handleParentCommand(sb, msg, Deno.env.get("TELEGRAM_BOT_TOKEN"))) {
    // Родитель: /start p_<код>. Не попадает в обращения.
    return new Response("ok");
  }
  const start = update.message && chat.type === "private" ? START.exec(text.trim()) : null;
  if (start) {
    const { data: name } = await sb.rpc("tg_link_claim", { p_code: start[1].toLowerCase(), p_chat: chat.id, p_username: chat.username ?? null, p_first_name: chat.first_name ?? null });
    if (name) await welcome(chat.id, String(name));
    else await reply(chat.id, "Ссылка устарела или уже использована. Возьми новую в Искре: Профиль → Настройки → Telegram.");
    text = name ? "/start · подключил напоминания" : "/start · ссылка не подошла";
  }
  if (update.message && !group && !start && await handleStudentConversation(update.update_id, sb, tg, sendStudentSticker, msg)) return new Response("ok");
  const now = new Date().toISOString();
  const { data: thread, error } = await sb.from("tg_threads").upsert({ chat_id: chat.id, username: chat.username ?? null, first_name: chat.first_name ?? null, last_name: chat.last_name ?? null, last_message_text: text.slice(0,200), last_message_at: now, last_in_at: now }, { onConflict: "chat_id" }).select("id").single();
  if (error || !thread) return new Response("ok");
  await sb.from("tg_messages").insert({ thread_id: thread.id, direction: "in", text, tg_message_id: msg.message_id ?? null });
  return new Response("ok");
});
