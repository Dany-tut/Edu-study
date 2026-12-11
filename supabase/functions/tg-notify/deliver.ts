import { buildCard, classify, type Row } from './card.ts';
export type TelegramResponse = { status: number; json: { ok?: boolean; error_code?: number; description?: string; parameters?: { retry_after?: number }; result?: { message_id?: number } } };
export type Telegram = (method: string, body: Record<string, unknown>) => Promise<TelegramResponse>;
export class DeliveryError extends Error {
  constructor(public result: Exclude<ReturnType<typeof classify>, { ok: true }>) { super(result.error); }
}
function check(response: TelegramResponse) {
  const status = response.json.ok === false ? response.json.error_code ?? 500 : response.status;
  const result = classify(status, response.json.description ?? '', response.json.parameters?.retry_after);
  if (!result.ok) throw new DeliveryError(result);
}
export function soundAllowed(row: Row, used: number, now: Date) {
  if (row.event === 'submitted' || used >= 3) return false;
  const local = new Date(now.getTime() + 3 * 3600_000);
  const minutes = local.getUTCHours() * 60 + local.getUTCMinutes();
  return minutes >= 480 && minutes < 1290
    && !(local.getUTCDay() >= 1 && local.getUTCDay() <= 5 && minutes < 870);
}
/** Caller records the new message before retiring the previous one. */
export async function deliverCard(row: Row, tg: Telegram, app: string, image: string, sound: boolean, now: Date) {
  const card = buildCard(row, app, now);
  const markup = { inline_keyboard: card.buttons };
  if (row.event === 'submitted' && row.card_message_id) {
    const response = await tg(row.card_has_photo ? 'editMessageCaption' : 'editMessageText', {
      chat_id: row.chat_id, message_id: row.card_message_id, parse_mode: 'HTML', reply_markup: markup,
      ...(row.card_has_photo ? { caption: card.caption } : { text: card.caption }),
    });
    if ((response.status === 200 && response.json.ok !== false) || /message is not modified/i.test(response.json.description ?? '')) {
      return { messageId: row.card_message_id, hasPhoto: !!row.card_has_photo, sound: false, replaced: false };
    }
    // A deleted message can be recreated quietly; rate/permission errors retry normally.
    if (!(response.status === 400 && /message to edit not found/i.test(response.json.description ?? ''))) check(response);
  }
  const base = { chat_id: row.chat_id, parse_mode: 'HTML', reply_markup: markup, disable_notification: !sound };
  let hasPhoto = true;
  let response = await tg('sendPhoto', { ...base, photo: image, caption: card.caption });
  if (response.status === 400 && /photo|file|url|image/i.test(response.json.description ?? '')) {
    hasPhoto = false;
    response = await tg('sendMessage', { ...base, text: card.caption, link_preview_options: { is_disabled: true } });
  }
  check(response);
  const messageId = response.json.result?.message_id;
  if (!messageId) throw new DeliveryError({ ok: false, error: 'invalid_telegram_response', blocked: false, retry: true });
  return { messageId, hasPhoto, sound, replaced: !!row.card_message_id };
}
export async function retireCard(row: Row, tg: Telegram, now: Date) {
  if (!row.card_message_id) return;
  const fresh = row.card_sent_at && now.getTime() - Date.parse(row.card_sent_at) < 48 * 3600_000;
  const deleted = fresh ? await tg('deleteMessage', { chat_id: row.chat_id, message_id: row.card_message_id }) : null;
  if (deleted?.status === 200 && deleted.json.ok !== false) return;
  await tg(row.card_has_photo ? 'editMessageCaption' : 'editMessageText', {
    chat_id: row.chat_id, message_id: row.card_message_id, reply_markup: { inline_keyboard: [] },
    ...(row.card_has_photo ? { caption: 'Обновлено ниже ↓' } : { text: 'Обновлено ниже ↓' }),
  });
}
