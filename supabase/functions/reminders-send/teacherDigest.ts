import { tgImage } from "../_shared/tgImages.ts";

type Digest = { chat_id: number; title: string; body: string; phase: string };
type TelegramPost = (
  method: "sendPhoto" | "sendMessage",
  payload: Record<string, unknown>,
) => Promise<{ status: number; description: string }>;

export async function sendTeacherDigest(
  digest: Digest,
  appUrl: string,
  images: string,
  post: TelegramPost,
) {
  const upcoming = digest.phase === "before_lesson" || digest.phase === "before_lesson_tomorrow";
  const day = digest.phase === "evening" || digest.phase === "before_lesson_tomorrow" ? "tomorrow" : "today";
  const text = digest.title + "\n\n" + digest.body;
  const base = {
    chat_id: digest.chat_id,
    reply_markup: { inline_keyboard: [[{ text: "Открыть Искру", url: new URL(`/?lessonPreparation=${day}#/teacher`, appUrl).href }]] },
  };
  if (upcoming) {
    const photo = await post("sendPhoto", {
      ...base,
      photo: tgImage(images, "teacher-prelesson"),
      caption: text,
    });
    // A rejected attachment is a definitive failure. Ambiguous timeouts and
    // rate limits flow through the existing queue without a duplicate message.
    if (photo.status !== 400 || !/photo|file|url|image/i.test(photo.description)) {
      return { ...photo, photo: photo.status >= 200 && photo.status < 300 };
    }
  }
  return { ...await post("sendMessage", { ...base, text }), photo: false };
}
