// Revision prevents Telegram from reusing the previous cached cover.
export const tgImage = (base: string, image: string) => `${base}/telegram/cards/${image}.jpg?v=20261211-readable`;
