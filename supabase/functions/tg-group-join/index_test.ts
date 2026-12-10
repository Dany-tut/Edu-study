import { assertEquals } from "jsr:@std/assert@1";
import { verifyInitData } from "./index.ts";

const enc = new TextEncoder();
async function sign(fields: Record<string, string>, bot: string) {
  const mac = async (key: Uint8Array | ArrayBuffer, data: string) => crypto.subtle.sign("HMAC", await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]), enc.encode(data));
  const check = Object.entries(fields).map(([k, v]) => `${k}=${v}`).sort().join("\n");
  const hash = [...new Uint8Array(await mac(await mac(enc.encode("WebAppData"), bot), check))].map(x => x.toString(16).padStart(2, "0")).join("");
  return new URLSearchParams({ ...fields, hash }).toString();
}
const BOT = "123:ABC";
const now = String(Math.floor(Date.now() / 1000));
const user = JSON.stringify({ id: 42, first_name: "Маша", username: "masha" });

Deno.test("подпись верна — отдаёт пользователя", async () => {
  const u = await verifyInitData(await sign({ auth_date: now, query_id: "q", user }, BOT), BOT);
  assertEquals(u?.id, 42);
});
Deno.test("чужой токен бота — отказ", async () => {
  assertEquals(await verifyInitData(await sign({ auth_date: now, user }, "999:ZZZ"), BOT), null);
});
Deno.test("подменённый пользователь — отказ", async () => {
  const s = (await sign({ auth_date: now, user }, BOT)).replace("42", "43");
  assertEquals(await verifyInitData(s, BOT), null);
});
Deno.test("устаревшая подпись — отказ", async () => {
  assertEquals(await verifyInitData(await sign({ auth_date: "1000", user }, BOT), BOT), null);
});
