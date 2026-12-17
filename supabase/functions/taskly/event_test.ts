import { assertEquals } from 'jsr:@std/assert@1';
import { eventUrl, hubBody, hubClose, hubSend, rowEvent, sameSecret, type OutRow } from '../_shared/taskly.ts';

const row: OutRow = {
  id: '1', hub_link: 'lnk_12345678', role: 'student', type: 'homework', event: 'homework_assigned',
  title: 'Новое задание', body: 'Алканы — до пятницы', link: { page: 'home', lessonRef: 'ch-12' },
  student_id: 'aaaaaaaa-0000-0000-0000-000000000001', silent: false, happened_at: '2026-12-17T10:00:00Z',
  dedupe_key: 'n:5e0f',
};
const app = 'https://iskra-study.ru';

Deno.test('ученик: ссылка ведёт к работе, урок — к уроку, перенос — на главную', () => {
  assertEquals(eventUrl(app, row), `${app}/?open=ch-12&view=work&student=${row.student_id}`);
  assertEquals(eventUrl(app, { ...row, event: 'lesson_unlocked' }), `${app}/?open=ch-12&view=lesson&student=${row.student_id}`);
  assertEquals(eventUrl(app, { ...row, event: 'lesson_moved' }), `${app}/?open=home`);
  assertEquals(eventUrl(app, { ...row, link: {} }), `${app}/?open=home`);
});

Deno.test('учитель: ссылка в кабинет, чужой student в адрес не попадает', () => {
  assertEquals(eventUrl(app, { ...row, role: 'teacher', event: 'hw_submitted' }), `${app}/`);
});

Deno.test('тело события по контракту: id без двоеточия, лимиты, пояс, silent только когда нужен', () => {
  const body = hubBody(row.hub_link, rowEvent(app, { ...row, title: 'т'.repeat(200), body: '' }));
  assertEquals(body.id, 'n-5e0f');
  assertEquals(body.title.length, 80);
  assertEquals(body.text.length, 200);
  assertEquals(body.at, '2026-12-17T10:00:00.000+00:00');
  assertEquals('silent' in body, false);
  assertEquals(hubBody(row.hub_link, rowEvent(app, { ...row, silent: true })).silent, true);
});

Deno.test('ответы сервера: 200 — ok, 410 — closed, остальное и обрыв сети — failed', async () => {
  const answer = (status: number) => (() => Promise.resolve(new Response(null, { status }))) as typeof fetch;
  const o = (status: number) => ({ url: 'https://hub.test', key: 'k'.repeat(32), fetch: answer(status) });
  const event = rowEvent(app, row);
  assertEquals(await hubSend(row.hub_link, event, o(200)), 'ok');
  assertEquals(await hubSend(row.hub_link, event, o(410)), 'closed');
  assertEquals(await hubSend(row.hub_link, event, o(404)), 'failed');
  assertEquals(await hubSend(row.hub_link, event, o(500)), 'failed');
  assertEquals(await hubSend(row.hub_link, event, { ...o(200), fetch: () => Promise.reject(new Error('net')) }), 'failed');
  assertEquals(await hubClose(row.hub_link, o(404)), true);
  assertEquals(await hubClose(row.hub_link, o(500)), false);
});

Deno.test('ключ отправляется заголовком Bearer и сравнивается целиком', async () => {
  let seen = '';
  const spy = ((_: string, init: RequestInit) => { seen = new Headers(init.headers).get('Authorization') ?? ''; return Promise.resolve(new Response(null, { status: 200 })); }) as typeof fetch;
  await hubSend(row.hub_link, rowEvent(app, row), { url: 'https://hub.test', key: 'secret-key', fetch: spy });
  assertEquals(seen, 'Bearer secret-key');
  assertEquals(sameSecret('abc', 'abc'), true);
  assertEquals(sameSecret('abc', 'abd'), false);
  assertEquals(sameSecret('', ''), false);
});
