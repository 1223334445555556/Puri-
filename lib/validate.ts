import { MAX_CHAT_CHARS, MAX_HISTORY_MESSAGES, MAX_IMAGE_CHARS } from "./config";
import type { ChatTurn } from "./gemini";

export function jsonResponse(body: unknown, status = 200, extraHeaders?: HeadersInit) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

export function parseChatHistory(input: unknown): ChatTurn[] {
  if (!input || typeof input !== "object") {
    throw new Error("Request body must be a JSON object with a messages array.");
  }
  const messages = (input as { messages?: unknown }).messages;
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new Error("Send at least one chat message.");
  }
  if (messages.length > MAX_HISTORY_MESSAGES) {
    throw new Error(`Keep the conversation to ${MAX_HISTORY_MESSAGES} messages or fewer.`);
  }

  const history: ChatTurn[] = messages.map((item, index) => {
    if (!item || typeof item !== "object") {
      throw new Error(`Message ${index + 1} is invalid.`);
    }
    const role = (item as { role?: unknown }).role;
    const content = (item as { content?: unknown }).content;
    if (role !== "user" && role !== "assistant") {
      throw new Error(`Message ${index + 1} must be from the user or the assistant.`);
    }
    if (typeof content !== "string") {
      throw new Error(`Message ${index + 1} must be text.`);
    }
    const trimmed = content.trim();
    if (!trimmed) {
      throw new Error(`Message ${index + 1} is empty.`);
    }
    if (trimmed.length > MAX_CHAT_CHARS) {
      throw new Error(`Each message must be ${MAX_CHAT_CHARS} characters or fewer.`);
    }
    return { role, content: trimmed };
  });

  if (history[history.length - 1]?.role !== "user") {
    throw new Error("The last message must be from the user.");
  }
  return history;
}

export function parseImagePrompt(input: unknown): string {
  if (!input || typeof input !== "object") {
    throw new Error("Request body must be a JSON object with a prompt.");
  }
  const prompt = (input as { prompt?: unknown }).prompt;
  if (typeof prompt !== "string") {
    throw new Error("Image prompt must be text.");
  }
  const trimmed = prompt.trim();
  if (!trimmed) {
    throw new Error("Write a short description of the image you want.");
  }
  if (trimmed.length > MAX_IMAGE_CHARS) {
    throw new Error(`Image prompts must be ${MAX_IMAGE_CHARS} characters or fewer.`);
  }
  return trimmed;
}
