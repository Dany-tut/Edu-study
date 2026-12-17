type Db = { rpc(name: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }> };
type Telegram = (method: string, payload: Record<string, unknown>) => Promise<Response | null>;
type Chat = { id: number; type: string; username?: string; first_name?: string; last_name?: string };
type Image = { file_id: string };
type Incoming = {
  message_id: number; chat: Chat; from?: { id: number }; text?: string; caption?: string;
  reply_to_message?: { message_id: number }; photo?: Image[];
  document?: Image & { mime_type?: string; file_size?: number };
};
type Callback = { id: string; data?: string; from?: { id: number }; message?: Incoming };
type Intent = "help" | "issue_lesson" | "issue_homework" | "issue_other" | "report" | "other" |
  "tired" | "pause" | "resume" | "thanks" | "okay" | "later" | "hour" | "tomorrow";
type Result = { kind: string; target?: string | null };

const KEY = /^q:[a-f0-9-]{36}$/;
const CALLBACKS = new Map<string, Intent>([
  ["help", "help"], ["later", "later"], ["hour", "hour"], ["tomorrow", "tomorrow"],
  ["resume", "resume"], ["lesson", "issue_lesson"], ["homework", "issue_homework"], ["other", "issue_other"],
]);

export function studentIntent(input: string, image = false): Intent {
  const text = input.toLowerCase().replace(/ё/g, "е").replace(/[\p{P}\p{S}]+/gu, " ").trim().replace(/\s+/g, " ");
  if (image || /(?:^|\s)(?:ошибк[ауеи]|сломал(?:ось|ся|ась)|не (?:открыва(?:ется|ются)|работает|грузится|отправляется|засчитало|играет))(?:\s|$)/.test(text)) return "report";
  if (/^(?:помощь|нужна помощь|помоги(?:те)?(?: пожалуйста)?|help|проблема)$/.test(text)) return "help";
  if (/^(?:отстань(?: пожалуйста)?|хватит(?: мне)? напоминать|не напоминай(?: мне)?|перестань напоминать|отключи напоминания)$/.test(text)) return "pause";
  if (/^(?:верни|включи|возобнови) напоминания$/.test(text)) return "resume";
  if (/^(?:(?:я |очень |я очень )?устал[аи]?|(?:сегодня )?нет сил|тяжелый день|не могу сегодня|ой боже)$/.test(text)) return "tired";
  if (/^(?:(?:давай |напомни )?позже|потом|не сейчас|давай потом)$/.test(text)) return "later";
  if (/^(?:большое )?(?:спасибо(?: тебе| большое| огромное)?|благодарю)$/.test(text)) return "thanks";
  if (/^(?:хорошо(?: сделаю)?|ок(?:ей)?|понял[аи]?|ладно|договорились)$/.test(text)) return "okay";
  return "other";
}

const keyOf = (value: string | null | undefined) => value && KEY.test(value) ? value : "";
const button = (text: string, callback_data: string) => ({ text, callback_data });

export async function handleStudentConversation(
  updateId: number, db: Db, tg: Telegram, sticker: (chat: number) => Promise<boolean>, msg?: Incoming, cb?: Callback,
): Promise<boolean> {
  const chat = (cb?.message ?? msg)?.chat;
  if (!chat || chat.type !== "private" || chat.id <= 0 || (cb?.from ?? msg?.from)?.id !== chat.id || !Number.isSafeInteger(updateId)) return false;
  const [prefix, command, rawTarget] = String(cb?.data ?? "").split("|");
  const action = cb && prefix === "sc" ? CALLBACKS.get(command) : undefined;
  if (cb && (!action || (rawTarget && !keyOf(rawTarget)))) return false;
  const target = keyOf(rawTarget);
  const doc = msg?.document;
  const lastPhoto = msg?.photo?.at(-1);
  const image = lastPhoto?.file_id ?? (doc && /^(image\/png|image\/jpeg|image\/webp)$/.test(doc.mime_type ?? "") &&
    (doc.file_size ?? 0) <= 5_000_000 ? doc.file_id : undefined);
  const text = (msg?.text ?? msg?.caption ?? (image ? "Скриншот" : "")).trim();
  if (!cb && (!text || (/^\//.test(text) && !/^\/help(?:@\w+)?$/i.test(text)))) return false;
  const intent: Intent = action ?? (/^\/help(?:@\w+)?$/i.test(text) ? "help" : studentIntent(text, !!image));
  const { data, error } = await db.rpc("tg_student_conversation", {
    p_chat: chat.id, p_update: updateId, p_action: intent,
    p_message: {
      ...(target ? { target } : {}), id: msg?.message_id, image, text: text.slice(0,4000),
      reply: msg?.reply_to_message?.message_id, username: chat.username, first: chat.first_name, last: chat.last_name,
    },
  });
  const result = data as Result | null;
  if (cb) await tg("answerCallbackQuery", {
    callback_query_id: cb.id, ...(error || !result || result.kind === "expired" ? { text: "Кнопка устарела" } : {}),
  });
  if (error || !result) return !!cb;
  if (result.kind === "other") return false;
  if (result.kind === "duplicate" || result.kind === "expired") return true;

  const send = (text: string, inline_keyboard?: ReturnType<typeof button>[][]) => tg("sendMessage", {
    chat_id: chat.id, text, disable_notification: true,
    ...(inline_keyboard ? { reply_markup: { inline_keyboard } } : {}),
  });
  const entity = keyOf(result.target);
  const suffix = entity ? "|" + entity : "";
  const help = [[button("Не открывается ДЗ", "sc|homework"), button("Проблема с уроком", "sc|lesson")],
    [button("Другое", "sc|other")]];
  const times = entity ? [[button("Через час", "sc|hour" + suffix), button("Завтра", "sc|tomorrow" + suffix)]]
    : [[button("Мои долги", "debts:0")]];
  switch (result.kind) {
    case "help":
      await send("Я рядом 💜 Что случилось? Можно сразу написать и приложить скриншот.", help);
      break;
    case "issue_homework":
      await send("Давай разберёмся 💜 Напиши название домашки и что происходит при открытии. Если есть скриншот, приложи его.");
      break;
    case "issue_lesson":
      await send("Помогу 💜 Напиши, на каком уроке и что пошло не так. Можно приложить скриншот.");
      break;
    case "issue_other":
      await send("Расскажи, что случилось. Можно приложить скриншот 💜");
      break;
    case "clarify":
      await send("Тебе помочь с заданием или напомнить позже? 💜",
        [[button("Нужна помощь", "sc|help" + suffix), button("Напомнить позже", "sc|later" + suffix)]]);
      break;
    case "logged":
      await send("Сообщение получено 💜 Передала в поддержку Искры. Ответ придёт сюда.");
      break;
    case "pause":
      await send("Ой, понимаю. Иногда день и правда тяжёлый 💜 Поставила напоминания о домашке на паузу. Дай себе передышку. Когда будут силы, можно вернуться и начать с маленького шага.",
        [[button("Вернуть напоминания", "sc|resume")]]);
      break;
    case "resume":
      await send("Напоминания о домашке снова включены 💜 Двигаемся в твоём темпе!");
      break;
    case "tired":
      await send("Понимаю 💜 Можно выдохнуть и немного отдохнуть. Потом начни с одного маленького шага — у тебя получится!" +
        (entity ? " Когда напомнить?" : ""), entity ? times : undefined);
      break;
    case "later":
      await send(entity ? "Конечно 💜 Когда напомнить?" : "Конечно 💜 Открой нужную домашку из списка или нажми «Напомнить позже» под её карточкой.", times);
      break;
    case "hour":
    case "tomorrow":
      await send("Выбери домашку, о которой напомнить 💜", times);
      break;
    case "thanks":
    case "okay": {
      const sent = await send(result.kind === "thanks" ? "Ой, как мило! Спасибо тебе 💜" : "Договорились 💜 У тебя получится. Можно начать с малого!");
      if (sent?.ok) await sticker(chat.id);
      break;
    }
    default:
      await send(result.kind.startsWith("Напомню ") ? result.kind + " 💜" : result.kind);
  }
  return true;
}
