// tg-reply — ответ админа из админки → уходит человеку в Telegram + запись 'out'.
// verify_jwt=true; дополнительно проверяем роль admin.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { MFA_REQUIRED, mfaPending } from "../_shared/mfa.ts";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const url = Deno.env.get("SUPABASE_URL")!, anon = Deno.env.get("SUPABASE_ANON_KEY")!, service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, token = Deno.env.get("TELEGRAM_BOT_TOKEN");
  if (!token) return json({ error: "not_configured" }, 200);
  const authHeader = req.headers.get("Authorization") ?? "";
  const userClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
  const { data: { user } } = await userClient.auth.getUser();
  if (user?.app_metadata?.role !== "admin") return json({ error: "forbidden" }, 403);
  if (mfaPending(user, authHeader)) return json(MFA_REQUIRED, 403);
  let body: Record<string, unknown> = {}; try { body = await req.json(); } catch {}
  const svc = createClient(url, service);
  const threadId = String(body.thread_id ?? "");
  if (body.action === "image") {
    const messageId = String(body.message_id ?? "");
    const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
    if (!uuid.test(threadId) || !uuid.test(messageId)) return json({ error: "bad_request" }, 400);
    const { data: message } = await svc.from("tg_messages").select("telegram_image_id")
      .eq("id", messageId).eq("thread_id", threadId).eq("direction","in").maybeSingle();
    if (!message?.telegram_image_id) return json({ error: "image_not_found" }, 404);
    try {
      const response = await fetch(`https://api.telegram.org/bot${token}/getFile`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file_id: message.telegram_image_id }), signal: AbortSignal.timeout(10000),
      });
      const info = await response.json();
      const path = info.result?.file_path;
      const format = typeof path === "string" ? /^(?:photos|documents)\/[a-z0-9_-]+\.(jpg|jpeg|png|webp)$/i.exec(path) : null;
      if (!response.ok || !info.ok || !format || Number(info.result?.file_size) > 5_000_000) {
        return json({ error: "file_unavailable" }, 502);
      }
      const file = await fetch(`https://api.telegram.org/file/bot${token}/${path}`, {signal: AbortSignal.timeout(10000)});
      if (!file.ok || Number(file.headers.get("content-length")) > 5_000_000) return json({ error: "file_unavailable" }, 502);
      const bytes = await file.arrayBuffer();
      if (!bytes.byteLength || bytes.byteLength > 5_000_000) return json({ error: "file_unavailable" }, 502);
      return new Response(bytes, { headers: { ...CORS, "Content-Type": "application/octet-stream",
        "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
        "Content-Disposition": `attachment; filename="iskra-screenshot.${format[1].toLowerCase()}"`,
        "Access-Control-Expose-Headers": "Content-Disposition" } });
    } catch { return json({ error: "file_unavailable" }, 502); }
  }
  const text = String(body.text ?? "").trim().slice(0, 4000);
  if (!threadId || !text) return json({ error: "bad_request" }, 400);
  const { data: thread } = await svc.from("tg_threads").select("chat_id").eq("id", threadId).single();
  if (!thread) return json({ error: "thread_not_found" }, 404);
  const tg = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: thread.chat_id, text }) });
  const tgJson = await tg.json().catch(() => ({}));
  if (!tg.ok) return json({ ok: false, tg: tgJson }, 502);
  const now = new Date().toISOString();
  await svc.from("tg_messages").insert({ thread_id: threadId, direction: "out", text, tg_message_id: tgJson?.result?.message_id ?? null });
  await svc.from("tg_threads").update({ last_message_text: text.slice(0, 200), last_message_at: now }).eq("id", threadId);
  return json({ ok: true });
});
