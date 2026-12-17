import { assertEquals, assert } from "jsr:@std/assert@1";
import { buildCard, classify, deepLink, typo, type Row } from "./card.ts";

const row = (o: Partial<Row>): Row => ({
  id: "30000000-0000-0000-0000-000000000001", student_id: "s", chat_id: 1, event: "assigned", entity_key: "hw:00000000-0000-0000-0000-000000000001",
  homework_id: null, lesson_ref: "hw-00000000-0000-0000-0000-000000000001", title: "Новая домашка",
  body: "«Реакции ионного обмена» · до 13.12.", link: {}, card_message_id: null, card_sent_at: null,
  card_has_photo: null, card_state: null, sounds_today: 0, ...o,
});

Deno.test("новое ДЗ: открыть, попросить помощи и выбрать время", () => {
  const c = buildCard(row({}), "https://iskra-study.ru", new Date("2026-12-10T10:00:00Z"));
  assertEquals(c.image, "assigned");
  assertEquals(c.buttons[0][0].url, "https://iskra-study.ru/?open=hw-00000000-0000-0000-0000-000000000001&view=work&student=s");
  assertEquals(c.buttons[1].map(b => b.text), ["Нужна помощь", "Напомнить позже"]);
  assert(c.caption.startsWith("<b>📚 Новое задание</b>"));
});

Deno.test("вечером выбор времени остаётся доступен", () => {
  const c = buildCard(row({}), "https://x", new Date("2026-12-10T16:00:00Z"));
  assertEquals(c.buttons[1].map(b => b.text), ["Нужна помощь", "Напомнить позже"]);
});

Deno.test("оценка: без кнопок отложить, HTML экранируется", () => {
  const c = buildCard(row({ event: "graded", body: "Оценка: 5 <отлично>" }), "https://x", new Date());
  assertEquals(c.buttons.length, 2);
  assert(c.caption.includes("&lt;отлично&gt;"));
});

Deno.test("длинный ключ — короткий callback по UUID очереди", () => {
  const c = buildCard(row({ entity_key: "ls:" + "x".repeat(80) }), "https://x", new Date("2026-12-10T10:00:00Z"));
  assertEquals(c.buttons.length, 3);
  assert(c.buttons[1][0].callback_data?.startsWith("sc|help|q:"));
  assert(c.buttons[1].every(b => new TextEncoder().encode(b.callback_data).length <= 64));
});

Deno.test("перенос ведёт на главную", () => {
  assertEquals(deepLink("https://x", { event: "moved", lesson_ref: null, link: { scheduleId: "1" } }), "https://x/?open=home");
});

Deno.test("типографика: предлоги не висят", () => {
  assertEquals(typo("Сдать до пятницы и в срок"), "Сдать до пятницы и в срок");
});

Deno.test("classify: 403 — заблокирован, 429 — повтор", () => {
  assertEquals(classify(403, "Forbidden: bot was blocked by the user"), { ok: false, error: "blocked", blocked: true, retry: false });
  const r = classify(429, "Too Many Requests", 7);
  assertEquals(r.ok === false && r.retryAfter, 7);
});

Deno.test("сообщение учителя из Тестли: разбор в Искре и «Прочитано»", () => {
  const id = "40000000-0000-0000-0000-000000000004";
  const c = buildCard(row({ event: "teacher", title: "✅ ДЗ № 1 · Алканы", body: "16 из 20 · 80%\n\n«Посмотри ошибки»\n— Даня",
    link: { page: "home", lessonRef: "hw-00000000-0000-0000-0000-000000000001", testlyMessageId: id, kind: "result" } }), "https://iskra-study.ru", new Date());
  assertEquals(c.image, "graded");
  assert(c.caption.startsWith("<b>✅") && c.caption.includes("Алканы</b>"));
  assertEquals(c.buttons[0][0].text, "Открыть разбор");
  assertEquals(c.buttons[0][0].url, "https://iskra-study.ru/?open=hw-00000000-0000-0000-0000-000000000001&view=work&student=s");
  assertEquals(c.buttons[1][0].callback_data, `tl|rd|${id}`);
  assertEquals(c.buttons[2][0].callback_data, "debts:0");
});

Deno.test("прогресс от учителя: на главную, обложка итога", () => {
  const c = buildCard(row({ event: "teacher", lesson_ref: null, title: "📈 Твой прогресс", body: "5 работ",
    link: { page: "home", testlyMessageId: "40000000-0000-0000-0000-000000000004", kind: "progress" } }), "https://x", new Date());
  assertEquals(c.image, "digest");
  assertEquals(c.buttons[0][0], { text: "Открыть Искру", url: "https://x/?open=home" });
});
