// reminders-send — отправляет напоминания ученикам и сводки преподавателям.
// Будит его крон reminders-dispatch (миграция 20261108100000_tg_reminders.sql),
// только когда в reminder_outbox есть строки к отправке.
//
// verify_jwt=false; защита — заголовок x-reminders-secret (тот же, что в Vault
// под именем reminders_cron_secret). Секреты: TELEGRAM_BOT_TOKEN,
// REMINDERS_CRON_SECRET, APP_URL (необязательно, кнопка «Открыть Искру»).
//
// Итог каждой строки — reminders_mark: sent; failed + blocked (ученик
// заблокировал бота, чат не найден); временная ошибка (429, 5xx, сеть) —
// обратно в очередь через 2 минуты, до 3 попыток.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { sendTeacherDigest } from "./teacherDigest.ts";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export type SendResult = { ok: true } | { ok: false; error: string; blocked: boolean; retry: boolean };

/** Ответ Telegram → итог строки. */
export function classify(status: number, description: string): SendResult {
  if (status >= 200 && status < 300) return { ok: true };
  const d = description.toLowerCase();
  if (status === 403 || d.includes("chat not found") || d.includes("user is deactivated")) {
    return { ok: false, error: d.includes("blocked") ? "blocked" : d.includes("deactivated") ? "deactivated" : status === 403 ? "forbidden" : "chat_not_found", blocked: true, retry: false };
  }
  if (status === 429 || status >= 500) return { ok: false, error: `telegram_${status}`, blocked: false, retry: true };
  return { ok: false, error: `telegram_${status}: ${description.slice(0, 200)}`, blocked: false, retry: false };
}

export function messageText(title: string, body: string): string {
  return `<b>${esc(title)}</b>\n${esc(body)}`;
}

Deno.serve(async (req: Request) => {
  const secret = Deno.env.get("REMINDERS_CRON_SECRET");
  if (!secret || req.headers.get("x-reminders-secret") !== secret) return new Response("forbidden", { status: 403 });
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN");
  if (!token) return new Response(JSON.stringify({ error: "not_configured" }), { status: 200 });
  const appUrl = Deno.env.get("APP_URL") ?? "https://edu-study-app.vercel.app";
  const images = (Deno.env.get("TG_IMAGE_BASE") ?? "https://edu-study-app.vercel.app").replace(/\/$/, "");
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const { data: rows, error } = await sb.rpc("reminders_claim", { p_limit: 50 });
  if (error) return new Response(JSON.stringify({ error: "claim_failed" }), { status: 500 });
  let sent = 0, failed = 0;
  for (const r of (rows ?? []) as { id: string; chat_id: number; title: string; body: string; phase: string }[]) {
    let result: SendResult;
    try {
      const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: r.chat_id,
          text: messageText(r.title, r.body),
          parse_mode: "HTML",
          reply_markup: { inline_keyboard: [[{ text: "Открыть Искру", url: appUrl }]] },
        }),
      });
      const json = await res.json().catch(() => ({}));
      result = classify(res.status, String(json?.description ?? ""));
    } catch {
      result = { ok: false, error: "network", blocked: false, retry: true };
    }
    if (result.ok) sent++; else failed++;
    await sb.rpc("reminders_mark", result.ok
      ? { p_id: r.id, p_ok: true }
      : { p_id: r.id, p_ok: false, p_error: result.error, p_blocked: !result.ok && result.blocked, p_retry: result.retry });
    // Telegram: не больше ~30 сообщений в секунду на бота.
    await new Promise(resolve => setTimeout(resolve, 40));
  }
  const { data: digests, error: digestError } = await sb.rpc("teacher_lesson_digest_claim", { p_limit: 20 });
  if (digestError) return new Response(JSON.stringify({ sent, failed, error: "teacher_claim_failed" }), { status: 500 });
  let teacherSent = 0, teacherPhotos = 0;
  for (const digest of (digests ?? []) as { id: string; chat_id: number; title: string; body: string; phase: string }[]) {
    let result: SendResult;
    let rateLimited = false;
    try {
      const telegram = await sendTeacherDigest(digest, appUrl, images, async (method, payload) => {
        const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(6000),
        });
        const body = await res.json().catch(() => null);
        return {
          status: res.ok && body?.ok !== true ? 502 : res.status,
          description: String(body?.description ?? ""),
        };
      });
      result = classify(telegram.status, telegram.description);
      rateLimited = telegram.status === 429;
      if (telegram.photo) teacherPhotos++;
    } catch {
      result = { ok: false, error: "network", blocked: false, retry: false };
    }
    const { error: markError } = await sb.rpc("teacher_lesson_digest_mark", {
      p_id: digest.id, p_chat: digest.chat_id, p_ok: result.ok, p_rate_limited: rateLimited, p_blocked: !result.ok && result.blocked,
    });
    if (markError) console.error("teacher_digest_mark_failed", markError.code);
    if (result.ok) teacherSent++;
    await new Promise(resolve => setTimeout(resolve, 40));
  }
  return new Response(JSON.stringify({ sent, failed, teacherSent, teacherPhotos }), { headers: { "Content-Type": "application/json" } });
});
