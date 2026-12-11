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
  await configureDebtCommand(tg);
  return { ok: true, before, short_description: BOT_SHORT_DESCRIPTION, description: BOT_DESCRIPTION };
}

/** Preserve existing commands; scope the personal command to private bot chats. */
export async function configureDebtCommand(tg: Telegram) {
  for (const language_code of ['', 'ru']) {
    const scope={type:'all_private_chats'};
    const current=await tg('getMyCommands',{scope,language_code});
    if(current.json.ok!==true)throw new Error('commands_read_failed');
    // A localized scope replaces the neutral one; merge neutral defaults too.
    const neutral=await tg('getMyCommands',{});
    const localized=await tg('getMyCommands',{language_code});
    if(neutral.json.ok!==true||localized.json.ok!==true)throw new Error('commands_read_failed');
    const merged=new Map<string,any>();
    for(const list of [neutral.json.result,localized.json.result,current.json.result])
      for(const command of Array.isArray(list)?list:[])merged.set(command.command,command);
    let commands=[...merged.values()];
    commands=[...commands.filter((c:any)=>c.command!=='debts'),{command:'debts',description:'Мои долги: несданное, доработки и пересдачи'}];
    if(commands.length>100)throw new Error('commands_limit');
    const saved=await tg('setMyCommands',{scope,language_code,commands});
    if(saved.json.ok!==true)throw new Error('commands_update_failed');
  }
}
