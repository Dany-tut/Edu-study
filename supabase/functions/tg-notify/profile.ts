import type { Telegram } from './deliver.ts';
export const BOT_SHORT_DESCRIPTION = 'Бот Искры: задания, оценки, записи уроков и напоминания. Всё важное об учёбе — в Telegram.';
export const BOT_DESCRIPTION = 'Привет! Я бот Искры. Присылаю задания, оценки, записи уроков и напоминания.\n\nЧтобы подключить уведомления, открой ссылку от преподавателя и войди в свой аккаунт Искры. Если аккаунта пока нет, попроси преподавателя выдать доступ.';
export async function configureProfile(tg: Telegram) {
  const before = { bot: (await tg('getMe', {})).json.result, short: (await tg('getMyShortDescription', {})).json.result, full: (await tg('getMyDescription', {})).json.result };
  for (const language_code of ['', 'ru']) {
    for (const [method, key, value] of [['setMyShortDescription','short_description',BOT_SHORT_DESCRIPTION],['setMyDescription','description',BOT_DESCRIPTION]]) {
      const r = await tg(method, { [key]: value, language_code });
      if (r.json.ok !== true) throw new Error('profile_update_failed');
    }
  }
  return { ok: true, before, short_description: BOT_SHORT_DESCRIPTION, description: BOT_DESCRIPTION };
}
