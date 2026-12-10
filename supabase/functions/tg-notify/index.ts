// tg-notify — отправляет ученикам уведомления Искры в Telegram живыми карточками.
// Будит крон tg-notify-dispatch (миграция 20261210140000_student_tg_notify.sql),
// только когда в tg_outbox есть созревшие строки.
//
// verify_jwt=false; защита — заголовок x-reminders-secret (секрет Vault
// reminders_cron_secret, в функции — REMINDERS_CRON_SECRET).
//
// Живая карточка: одно сообщение на ДЗ или урок. Новое событие по той же
// карточке — старое сообщение удаляется (Telegram разрешает это 48 часов) и
// приходит новое; если старое удалить нельзя, его подпись сворачивается в
// «Обновлено ниже ↓». Не больше 3 сообщений со звуком в день, остальные тихо.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { buildCard, classify, type Row } from "./card.ts";

const DELETE_WINDOW_MS = 47 * 3600_000;
const SOUND_PER_DAY = 3;

Deno.serve(async (req: Request) => {
  const secret = Deno.env.get("REMINDERS_CRON_SECRET");
  if (!secret || req.headers.get("x-reminders-secret") !== secret) return new Response("forbidden", { status: 403 });
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN");
  if (!token) return Response.json({ error: "not_configured" });
  const appUrl = (Deno.env.get("TG_LINK_BASE") ?? "https://iskra-study.ru").replace(/\/$/, "");
  const imgUrl = (Deno.env.get("TG_IMAGE_BASE") ?? "https://edu-study-app.vercel.app").replace(/\/$/, "");
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const tg = async (method: string, body: unknown) => {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, json };
  };

  const { data: rows, error } = await sb.rpc("tg_notify_claim", { p_limit: 50 });
  if (error) return Response.json({ error: "claim_failed" }, { status: 500 });
  // Повторно используем загруженную картинку, а не качаем её Telegram'у заново.
  const fileIds = new Map<string, string>();
  const soundsByChat = new Map<number, number>();
  let sent = 0, failed = 0;
  for (const r of (rows ?? []) as Row[]) {
    const used = soundsByChat.get(r.chat_id) ?? r.sounds_today ?? 0;
    const sound = used < SOUND_PER_DAY;
    const card = buildCard(r, appUrl, new Date());
    const photo = fileIds.get(card.image) ?? `${imgUrl}/telegram/cards/${card.image}.jpg`;
    const base = { chat_id: r.chat_id, parse_mode: "HTML", reply_markup: { inline_keyboard: card.buttons }, disable_notification: !sound };
    try {
      let res = await tg("sendPhoto", { ...base, photo, caption: card.caption });
      let hasPhoto = true;
      // Картинка недоступна — та же карточка текстом.
      if (res.status === 400 && /photo|file|url|image/i.test(String(res.json?.description ?? ""))) {
        res = await tg("sendMessage", { ...base, text: card.caption, link_preview_options: { is_disabled: true } });
        hasPhoto = false;
      }
      const result = classify(res.status, String(res.json?.description ?? ""), res.json?.parameters?.retry_after);
      if (!result.ok) {
        failed++;
        await sb.rpc("tg_notify_mark", { p_id: r.id, p_ok: false, p_error: result.error, p_blocked: result.blocked, p_retry: result.retry, p_retry_after: result.retryAfter ?? 120 });
        if (result.retryAfter) await new Promise(ok => setTimeout(ok, Math.min(result.retryAfter! * 1000, 5000)));
        continue;
      }
      const msg = res.json?.result;
      const sizes = msg?.photo as { file_id: string }[] | undefined;
      if (sizes?.length && !fileIds.has(card.image)) fileIds.set(card.image, sizes[sizes.length - 1].file_id);
      // Старая карточка того же ДЗ/урока: убрать, чтобы в чате была одна.
      if (r.card_message_id && r.card_message_id !== msg?.message_id) {
        const fresh = r.card_sent_at && Date.now() - new Date(r.card_sent_at).getTime() < DELETE_WINDOW_MS;
        const del = fresh ? await tg("deleteMessage", { chat_id: r.chat_id, message_id: r.card_message_id }) : null;
        if (!del || del.status !== 200) {
          const folded = { chat_id: r.chat_id, message_id: r.card_message_id, reply_markup: { inline_keyboard: [] } };
          await (r.card_has_photo
            ? tg("editMessageCaption", { ...folded, caption: "Обновлено ниже ↓" })
            : tg("editMessageText", { ...folded, text: "Обновлено ниже ↓" }));
        }
      }
      if (sound) soundsByChat.set(r.chat_id, used + 1); else soundsByChat.set(r.chat_id, used);
      sent++;
      await sb.rpc("tg_notify_mark", { p_id: r.id, p_ok: true, p_message_id: msg?.message_id ?? null, p_has_photo: hasPhoto, p_sound: sound });
    } catch {
      failed++;
      await sb.rpc("tg_notify_mark", { p_id: r.id, p_ok: false, p_error: "network", p_retry: true });
    }
    // Не больше ~1 сообщения в секунду в один чат и ~30 в секунду на бота.
    await new Promise(ok => setTimeout(ok, 60));
  }
  return Response.json({ sent, failed });
});
