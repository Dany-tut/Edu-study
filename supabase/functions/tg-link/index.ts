// tg-link — одноразовая ссылка t.me/<бот>?start=<код>: учитель для карточки
// ученика ({student_id}), сам ученик из настроек ({self:true}) или учитель
// для всей группы ({group_id, reset?}) — многоразовая ссылка start=g_<токен>.
// verify_jwt=true. Права (учитель этого ученика, функция reminders включена)
// проверяет tg_link_create под JWT учителя; здесь — только имя бота из getMe.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });
let botName: string | null = null;
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN");
  if (!token) return json({ error: "not_configured" });
  let body: Record<string, unknown> = {}; try { body = await req.json(); } catch { /* пусто */ }
  const self = body.self === true;
  const teacher = body.teacher === true;
  const studentId = String(body.student_id ?? "");
  const groupId = String(body.group_id ?? "");
  // all_students: ссылка для учеников без общей группы.
  const allStudents = body.all_students === true;
  const isGroup = allStudents || /^[0-9a-f-]{36}$/i.test(groupId);
  if (!teacher && !self && !isGroup && !/^[0-9a-f-]{36}$/i.test(studentId)) return json({ error: "bad_request" }, 400);
  const user = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  // self: ученик подключает сам из «Профиль → Настройки» (код на 15 минут).
  const { data, error } = teacher
    ? await user.rpc("teacher_lesson_telegram_create")
    : isGroup
    ? await user.rpc("tg_group_link_get", { p_group: allStudents ? null : groupId, p_reset: body.reset === true })
    : self
      ? await user.rpc("tg_my_link_create")
      : await user.rpc("tg_link_create", { p_student: studentId });
  const raw = Array.isArray(data) ? data[0] : data;
  const row = teacher ? { code: raw, expires_at: null }
    : raw && isGroup ? { code: raw.token, expires_at: null } : raw;
  if (error || !row?.code) return json({ error: "forbidden" }, 403);
  if (!botName) {
    const me = await fetch(`https://api.telegram.org/bot${token}/getMe`).then(r => r.json()).catch(() => null);
    botName = me?.result?.username ?? null;
  }
  if (!botName) return json({ error: "bot_unavailable" }, 502);
  return json({ url: `https://t.me/${botName}?start=${row.code}`, expires_at: row.expires_at });
});
