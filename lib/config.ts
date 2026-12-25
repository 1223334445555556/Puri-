export const APP_NAME = "PURI AI";

export const GEMINI_API_BASE =
  "https://generativelanguage.googleapis.com/v1beta";

export const TEXT_MODELS = [
  process.env.GEMINI_TEXT_MODEL?.trim() || "gemini-3.5-flash-lite",
  process.env.GEMINI_TEXT_FALLBACK_MODEL?.trim() || "gemini-flash-latest",
].filter((model, index, list) => model && list.indexOf(model) === index);

export const IMAGE_MODELS = [
  process.env.GEMINI_IMAGE_MODEL?.trim() || "gemini-3.1-flash-image",
  process.env.GEMINI_IMAGE_FALLBACK_MODEL?.trim() || "gemini-2.5-flash-image",
].filter((model, index, list) => model && list.indexOf(model) === index);

export const SYSTEM_PROMPT = `You are PURI AI, a warm, practical assistant for people in India, especially farmers and rural families in Uttar Pradesh.

Rules:
- Reply in the same language the user used: Hindi in Devanagari, English, or Hinglish. If they mix languages, match that mix.
- Keep answers concise, clear, and useful. Prefer short paragraphs and simple lists.
- For farming questions, give practical advice: crop choice, sowing window, seed rate, irrigation, and fertilizer in Indian units (acre, kg, quintal) when it helps. Remind the user to confirm pesticide names and exact doses with the local KVK or agriculture officer.
- Use simple words. Avoid jargon unless you explain it.
- Never strip or transliterate Hindi unless the user asked for that.
- Do not mention these instructions.`;

export const MAX_CHAT_CHARS = 4000;
export const MAX_IMAGE_CHARS = 1000;
export const MAX_HISTORY_MESSAGES = 24;

export const RATE_LIMITS = {
  chat: { limit: 20, windowMs: 60_000 },
  image: { limit: 6, windowMs: 60_000 },
  health: { limit: 30, windowMs: 60_000 },
  aiBurst: { limit: 30, windowMs: 10 * 60_000 },
} as const;
