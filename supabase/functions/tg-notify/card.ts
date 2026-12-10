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
  lesson: "🔓 Урок открылся",
  moved: "🗓 Занятие перенесено",
  test: "👋 Проверка связи",
  nudge: "👋 Продолжим курс?",
};
const IMAGE: Record<string, string> = {
  assigned: "assigned", reminder: "reminder", graded: "graded", returned: "returned",
  lesson: "lesson", moved: "moved", test: "welcome", nudge: "lesson",
};
const ACTION: Record<string, string> = {
  assigned: "Перейти к домашке", reminder: "Перейти к домашке", graded: "Открыть разбор",
  returned: "Исправить", lesson: "Перейти к уроку", moved: "Открыть расписание", test: "Открыть Искру",
  nudge: "Продолжить курс",
};

/** Склеивает короткие слова со следующим, чтобы они не висели в конце строки. */
export function typo(s: string): string {
  return s
    .replace(/(?<=^|[\s(«])([а-яёА-ЯЁa-zA-Z]{1,2}|\d+)\s+/g, "$1 ")
    .replace(/\s+([—–])\s/g, " $1 ");
}

/** Адрес в кабинете: ?open=<lessonRef> открывает урок или ДЗ после входа. */
export function deepLink(appUrl: string, r: Pick<Row, "event" | "lesson_ref" | "link">): string {
  const ref = r.lesson_ref ?? (typeof r.link?.lessonRef === "string" ? r.link.lessonRef : null);
  if (r.event === "moved" || r.event === "test" || !ref) return `${appUrl}/?open=home`;
  return `${appUrl}/?open=${encodeURIComponent(ref)}`;
}

export function buildCard(r: Row, appUrl: string, now: Date): { caption: string; image: string; buttons: Button[][] } {
  // Перенос/отмена: заголовок уведомления точнее («Занятие отменено»).
  const head = r.event === "moved" && r.title ? `🗓 ${r.title}` : (HEAD[r.event] ?? r.title);
  const lines = [`<b>${esc(typo(head))}</b>`];
  if (r.body) lines.push(esc(typo(r.body.trim())));
  if (r.event === "test") lines.push("", esc(typo("Настроить, что присылать, можно в Искре: Профиль → Настройки.")));
  const caption = lines.join("\n").slice(0, 1024);
  const buttons: Button[][] = [[{ text: ACTION[r.event] ?? "Открыть Искру", url: deepLink(appUrl, r) }]];
  // «Напомнить в 18:00» / «Позже» — только для ДЗ и если ключ влезает в 64 байта.
  const key = r.entity_key ?? "";
  if ((r.event === "assigned" || r.event === "reminder") && key && key.length <= 58) {
    const msk = new Date(now.getTime() + 3 * 3600_000);
    const minutes = msk.getUTCHours() * 60 + msk.getUTCMinutes();
    const row: Button[] = [];
    if (minutes < 17 * 60 + 55) row.push({ text: "Напомнить в 18:00", callback_data: `r18|${key}` });
    row.push({ text: "Позже", callback_data: `rl|${key}` });
    buttons.push(row);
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
