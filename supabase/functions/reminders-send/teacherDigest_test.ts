import assert from "node:assert/strict";
import { sendTeacherDigest } from "./teacherDigest.ts";

const app = "https://example.test";
const digest = { chat_id: 123, title: "Скоро урок", body: "16:00 · Химия\n\n• Добавить материалы" };
type Call = { method: string; payload: Record<string, unknown> };

async function deliver(phase: string, first = { status: 200, description: "" }) {
  const calls: Call[] = [];
  const result = await sendTeacherDigest({ ...digest, phase }, app, app, async (method, payload) => {
    calls.push({ method, payload });
    return calls.length === 1 ? first : { status: 200, description: "" };
  });
  return { calls, result };
}

Deno.test("upcoming lesson sends a single photo with the preparation checklist", async () => {
  const { calls, result } = await deliver("before_lesson");
  assert.equal(result.photo, true);
  assert.deepEqual(calls.map(call => call.method), ["sendPhoto"]);
  assert.match(String(calls[0].payload.photo), /teacher-prelesson\.jpg\?/);
  assert.equal(calls[0].payload.caption, digest.title + "\n\n" + digest.body);
  assert.match(JSON.stringify(calls[0].payload.reply_markup), /lessonPreparation=today/);
});

Deno.test("after-midnight lesson links to tomorrow and daily digests remain text", async () => {
  const { calls } = await deliver("before_lesson_tomorrow");
  assert.equal(calls[0].method, "sendPhoto");
  assert.match(JSON.stringify(calls[0].payload.reply_markup), /lessonPreparation=tomorrow/);
  assert.equal((await deliver("morning")).calls[0].method, "sendMessage");
  assert.equal((await deliver("evening")).calls[0].method, "sendMessage");
});

Deno.test("rejected attachment falls back to text, rate limit does not", async () => {
  const rejected = await deliver("before_lesson", { status: 400, description: "failed to get HTTP URL content" });
  assert.deepEqual(rejected.calls.map(call => call.method), ["sendPhoto", "sendMessage"]);
  assert.equal(rejected.result.photo, false);
  assert.equal(rejected.calls[1].payload.text, digest.title + "\n\n" + digest.body);
  const limited = await deliver("before_lesson", { status: 429, description: "Too Many Requests" });
  assert.equal(limited.calls.length, 1);
  assert.equal(limited.result.status, 429);
});
