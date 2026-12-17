// Сообщения учителя из Тестли в боте Искры: кнопка «👍 Прочитано» (callback tl|rd|<id>).
// Чат проверяет tg_testly_read; отметку ставит функция iskra в Тестли (тот же секрет моста,
// что у testly-bridge). После нажатия кнопка просто исчезает, как в боте Тестли: без «учитель видит».

const READ = /^tl\|rd\|([0-9a-f-]{36})$/i;
type Tg = (method: string, body: unknown) => Promise<Response | null>;
type Db = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> };
type Cb = { id: string; data?: string; from?: { id: number }; message?: { message_id: number; chat: { id: number; type: string }; reply_markup?: { inline_keyboard?: { text: string; url?: string; callback_data?: string }[][] } } };

export const isTestlyCallback = (data: unknown) => String(data ?? '').startsWith('tl|');

export async function handleTestlyCallback(cb: Cb, db: Db, tg: Tg): Promise<void> {
  const answer = (text: string) => tg('answerCallbackQuery', { callback_query_id: cb.id, text });
  const m = READ.exec(String(cb.data ?? ''));
  const chat = cb.message?.chat;
  if (!m || !chat || chat.type !== 'private' || cb.from?.id !== chat.id) { await answer('Кнопка устарела'); return; }
  const id = m[1].toLowerCase();
  const { data: ok } = await db.rpc('tg_testly_read', { p_chat: chat.id, p_msg: id });
  if (ok !== true) { await answer('Сообщение не найдено'); return; }
  let already = false;
  try {
    const res = await fetch(`${Deno.env.get('TESTLY_URL') ?? ''}/functions/v1/iskra`, {
      method: 'POST', signal: AbortSignal.timeout(8000),
      headers: { 'Content-Type': 'application/json', 'x-iskra-secret': Deno.env.get('TESTLY_ISKRA_SECRET') ?? '' },
      body: JSON.stringify({ action: 'message_read', messageId: id }),
    });
    const body = await res.json().catch(() => ({})) as { ok?: boolean; already?: boolean };
    if (!res.ok || !body.ok) { await answer('Не получилось, попробуй ещё раз'); return; }
    already = !!body.already;
  } catch { await answer('Не получилось, попробуй ещё раз'); return; }
  const keyboard = (cb.message!.reply_markup?.inline_keyboard ?? [])
    .map((row) => row.filter((b) => b.callback_data !== cb.data)).filter((row) => row.length);
  await tg('editMessageReplyMarkup', { chat_id: chat.id, message_id: cb.message!.message_id, reply_markup: { inline_keyboard: keyboard } });
  await answer(already ? 'Уже отмечено 👍' : 'Отмечено 👍');
}
