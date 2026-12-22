// Карточка уведомления: подпись, картинка и кнопки. Без сети — тестируется отдельно.

export type Row = {
  id: string; student_id: string; chat_id: number; event: string; entity_key: string | null;
  homework_id: string | null; lesson_ref: string | null; title: string; body: string;
  link: Record<string, unknown> | null; card_message_id: number | null; card_sent_at: string | null;
  card_has_photo: boolean | null; card_state: string | null; sounds_today: number | null;
};
type Button = { text: string; url?: string; callback_data?: string };

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const HEAD: Record<string, string> = {
  assigned: "📚 Новое задание",
  reminder: "⏰ Не забудь про домашку",
  graded: "✅ Домашку проверили",
  returned: "✏️ Домашку вернули на доработку",
  submitted: "📨 Работа на проверке",
  lesson: "🔓 Урок открылся",
  moved: "🗓 Занятие перенесено",
  test: "👋 Проверка связи",
  nudge: "👋 Продолжим курс?",
};
const IMAGE: Record<string, string> = {
  assigned: "assigned", reminder: "reminder", graded: "graded", returned: "returned", submitted: "submitted",
  lesson: "lesson", moved: "moved", test: "welcome", nudge: "lesson", lessons_open: "lessons-open",
};
const ACTION: Record<string, string> = {
  assigned: "Открыть ДЗ", reminder: "Открыть ДЗ", graded: "Открыть разбор",
  returned: "Исправить", lesson: "Перейти к уроку", moved: "Открыть расписание", test: "Открыть Искру",
  submitted: "Посмотреть работу",
  nudge: "Продолжить курс",
};

/** Склеивает короткие слова со следующим, чтобы они не висели в конце строки. */
export function typo(s: string): string {
  return s
    .replace(/(?<=^|[\s(«])([а-яёА-ЯЁa-zA-Z]{1,2}|\d+)\s+/g, "$1 ")
    .replace(/\s+([—–])\s/g, " $1 ");
}

/** Адрес в кабинете: ?open=<lessonRef> открывает урок или ДЗ после входа. */
export function deepLink(appUrl: string, r: Pick<Row, "event" | "lesson_ref" | "link"> & { student_id?: string }): string {
  const ref = r.lesson_ref ?? (typeof r.link?.lessonRef === "string" ? r.link.lessonRef : null);
  if (r.event === "moved" || r.event === "test" || !ref) return `${appUrl}/?open=home`;
  const query = new URLSearchParams({ open: ref, view: r.event === 'lesson' ? 'lesson' : 'work' });
  if (r.student_id) query.set('student', r.student_id);
  return `${appUrl}/?${query}`;
}

/** Сообщение учителя из Тестли (event teacher): заголовок и текст собирает Тестли, кнопки — Искра. */
const TEACHER_ACTION: Record<string, string> = { result: "Открыть разбор", question: "Открыть задание", progress: "Открыть Искру" };
const TESTLY_MSG = /^[0-9a-f-]{36}$/i;
/** «👍 Прочитано» → учитель в Тестли видит, что ученик прочитал; после нажатия кнопка исчезает. */
export function testlyReadButton(id: string): Button {
  return { text: "👍 Прочитано", callback_data: `tl|rd|${id}` };
}

export function buildCard(r: Row, appUrl: string, _now: Date): { caption: string; image: string; buttons: Button[][] } {
  // Перенос/отмена: заголовок уведомления точнее («Занятие отменено»).
  const head = r.event === "moved" && r.title ? `🗓 ${r.title}` : (HEAD[r.event] ?? r.title);
  const lines = [`<b>${esc(typo(head))}</b>`];
  if (r.body) lines.push(esc(typo(r.body.trim())));
  if (r.event === "test") lines.push("", esc(typo("Настроить, что присылать, можно в Искре: Профиль → Настройки.")));
  // Truncate before escaping, otherwise an HTML entity can be cut in half.
  const caption = lines.join("\n").length <= 1024 ? lines.join("\n")
    : `<b>${esc(typo(head).slice(0, 60))}</b>\n${esc(typo(r.body.trim()).slice(0, 120))}`;
  if (r.event === "teacher") {
    const kind = String(r.link?.kind ?? "result");
    const id = String(r.link?.testlyMessageId ?? "");
    const buttons: Button[][] = [[{ text: TEACHER_ACTION[kind] ?? "Открыть Искру", url: deepLink(appUrl, r) }]];
    if (TESTLY_MSG.test(id)) buttons.push([testlyReadButton(id)]);
    buttons.push([{ text: "Мои долги", callback_data: "debts:0" }]);
    return { caption, image: kind === "progress" ? "digest" : "graded", buttons };
  }
  const buttons: Button[][] = [[{ text: ACTION[r.event] ?? "Открыть Искру", url: deepLink(appUrl, r) }],
    [{ text: "Мои долги", callback_data: "debts:0" }]];
  const key = r.entity_key ? `q:${r.id}` : "";
  if ((r.event === "assigned" || r.event === "reminder" || r.event === "returned")
      && /^q:[a-f0-9-]{36}$/.test(key)) {
    buttons.splice(1, 0, [{ text: "Нужна помощь", callback_data: `sc|help|${key}` },
      { text: "Напомнить позже", callback_data: `sc|later|${key}` }]);
  }
  return { caption, image: IMAGE[r.event] ?? "welcome", buttons };
}

export type SendResult =
  | { ok: true; retryAfter?: undefined }
  | { ok: false; error: string; blocked: boolean; retry: boolean; retryAfter?: number };

/** Ответ Telegram → итог строки. */
export function classify(status: number, description: string, retryAfter?: number): SendResult {
  if (status >= 200 && status < 300) return { ok: true };
  const d = description.toLowerCase();
  if (status === 403 || d.includes("chat not found") || d.includes("user is deactivated")) {
    return { ok: false, error: d.includes("blocked") ? "blocked" : d.includes("deactivated") ? "deactivated" : status === 403 ? "forbidden" : "chat_not_found", blocked: true, retry: false };
  }
  if (status === 429) return { ok: false, error: "telegram_429", blocked: false, retry: true, retryAfter: Math.max(1, Number(retryAfter) || 30) };
  if (status >= 500) return { ok: false, error: `telegram_${status}`, blocked: false, retry: true };
  return { ok: false, error: `telegram_${status}: ${description.slice(0, 200)}`, blocked: false, retry: false };
}
