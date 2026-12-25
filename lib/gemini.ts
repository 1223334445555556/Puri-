import {
  GEMINI_API_BASE,
  IMAGE_MODELS,
  SYSTEM_PROMPT,
  TEXT_MODELS,
} from "./config";

export type ChatTurn = {
  role: "user" | "assistant";
  content: string;
};

export class GeminiError extends Error {
  status: number;
  model?: string;

  constructor(message: string, status = 502, model?: string) {
    super(message);
    this.name = "GeminiError";
    this.status = status;
    this.model = model;
  }
}

export function getApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  return key ? key : null;
}

export function redactSecrets(value: string): string {
  return value
    .replace(/AQ\.[A-Za-z0-9._\-]+/g, "[redacted]")
    .replace(/AIza[0-9A-Za-z_\-]{10,}/g, "[redacted]")
    .replace(/x-goog-api-key["']?\s*[:=]\s*["']?[^"',\s]+/gi, "x-goog-api-key=[redacted]");
}

function geminiHeaders(apiKey: string): HeadersInit {
  return {
    "Content-Type": "application/json; charset=utf-8",
    "x-goog-api-key": apiKey,
  };
}

function extractErrorMessage(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== "object") return fallback;
  const error = (payload as { error?: { message?: unknown; status?: unknown } }).error;
  if (error && typeof error.message === "string" && error.message.trim()) {
    const status = typeof error.status === "string" ? `${error.status}: ` : "";
    return redactSecrets(`${status}${error.message.trim()}`);
  }
  return fallback;
}

function shouldFallback(status: number, message: string): boolean {
  if (status === 404) return true;
  const lower = message.toLowerCase();
  return (
    lower.includes("no longer available") ||
    lower.includes("not found") ||
    lower.includes("is not found for api version") ||
    lower.includes("not supported for generatecontent")
  );
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { error: { message: redactSecrets(text.slice(0, 500)) } };
  }
}

async function generateContent(
  apiKey: string,
  model: string,
  body: unknown,
  timeoutMs: number,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(
      `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: geminiHeaders(apiKey),
        body: JSON.stringify(body),
        signal: controller.signal,
        cache: "no-store",
      },
    );
    const payload = await readJson(response);
    if (!response.ok) {
      throw new GeminiError(
        extractErrorMessage(
          payload,
          `Gemini request failed with HTTP ${response.status} for model ${model}.`,
        ),
        response.status,
        model,
      );
    }
    return payload;
  } catch (error) {
    if (error instanceof GeminiError) throw error;
    if (error instanceof Error && error.name === "AbortError") {
      throw new GeminiError(
        `Gemini timed out after ${Math.round(timeoutMs / 1000)} seconds while calling ${model}.`,
        504,
        model,
      );
    }
    const message = error instanceof Error ? error.message : "Unknown network error";
    throw new GeminiError(
      `Could not reach Gemini (${model}): ${redactSecrets(message)}`,
      502,
      model,
    );
  } finally {
    clearTimeout(timer);
  }
}

async function generateWithFallback(
  apiKey: string,
  models: string[],
  body: unknown,
  timeoutMs: number,
): Promise<{ payload: unknown; model: string }> {
  const failures: string[] = [];
  for (const model of models) {
    try {
      const payload = await generateContent(apiKey, model, body, timeoutMs);
      return { payload, model };
    } catch (error) {
      const geminiError =
        error instanceof GeminiError
          ? error
          : new GeminiError(error instanceof Error ? error.message : "Unknown Gemini error");
      failures.push(`${model}: ${geminiError.message}`);
      const canFallback =
        model !== models[models.length - 1] &&
        shouldFallback(geminiError.status, geminiError.message);
      if (!canFallback) {
        throw new GeminiError(failures.join(" | "), geminiError.status, model);
      }
    }
  }
  throw new GeminiError(failures.join(" | ") || "No Gemini models were configured.", 502);
}

function partsFromPayload(payload: unknown): Array<Record<string, unknown>> {
  if (!payload || typeof payload !== "object") return [];
  const candidates = (payload as { candidates?: unknown }).candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) return [];
  const content = (candidates[0] as { content?: { parts?: unknown } }).content;
  if (!content || !Array.isArray(content.parts)) return [];
  return content.parts.filter((part) => part && typeof part === "object") as Array<
    Record<string, unknown>
  >;
}

function textFromPayload(payload: unknown): string {
  return partsFromPayload(payload)
    .map((part) => (typeof part.text === "string" ? part.text : ""))
    .join("")
    .trim();
}

function blockReason(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const feedback = (payload as { promptFeedback?: { blockReason?: unknown } }).promptFeedback;
  if (feedback && typeof feedback.blockReason === "string") {
    return feedback.blockReason;
  }
  const candidates = (payload as { candidates?: Array<{ finishReason?: unknown }> }).candidates;
  const finish = candidates?.[0]?.finishReason;
  if (typeof finish === "string" && finish !== "STOP" && finish !== "MAX_TOKENS") {
    return finish;
  }
  return null;
}

export async function generateChatReply(
  apiKey: string,
  history: ChatTurn[],
): Promise<{ text: string; model: string }> {
  const body = {
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents: history.map((turn) => ({
      role: turn.role === "assistant" ? "model" : "user",
      parts: [{ text: turn.content }],
    })),
    generationConfig: {
      temperature: 0.6,
      maxOutputTokens: 2048,
    },
  };

  const { payload, model } = await generateWithFallback(apiKey, TEXT_MODELS, body, 45_000);
  const text = textFromPayload(payload);
  if (text) return { text, model };

  const reason = blockReason(payload);
  throw new GeminiError(
    reason
      ? `Gemini returned no text (${reason}) from model ${model}.`
      : `Gemini returned an empty reply from model ${model}.`,
    502,
    model,
  );
}

function inlineImage(part: Record<string, unknown>): { mimeType: string; data: string } | null {
  const blob = (part.inlineData ?? part.inline_data) as
    | { mimeType?: unknown; mime_type?: unknown; data?: unknown }
    | undefined;
  if (!blob || typeof blob.data !== "string" || !blob.data) return null;
  const mimeType =
    (typeof blob.mimeType === "string" && blob.mimeType) ||
    (typeof blob.mime_type === "string" && blob.mime_type) ||
    "image/png";
  return { mimeType, data: blob.data };
}

export async function generateImage(
  apiKey: string,
  prompt: string,
): Promise<{ mimeType: string; data: string; caption: string; model: string }> {
  const body = {
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `Generate a clear, high-quality image for this request. Do not add watermarks or extra captions unless asked.\n\n${prompt}`,
          },
        ],
      },
    ],
    generationConfig: {
      responseModalities: ["TEXT", "IMAGE"],
    },
  };

  const { payload, model } = await generateWithFallback(apiKey, IMAGE_MODELS, body, 90_000);
  const parts = partsFromPayload(payload);
  const image = parts.map(inlineImage).find((item) => item !== null);
  const caption = textFromPayload(payload);

  if (!image) {
    const reason = blockReason(payload);
    throw new GeminiError(
      caption
        ? `The image model (${model}) returned text but no image: ${caption}`
        : reason
          ? `The image model (${model}) returned no image (${reason}).`
          : `The image model (${model}) returned no image.`,
      502,
      model,
    );
  }

  return { ...image, caption, model };
}

export async function probeGemini(apiKey: string): Promise<{
  reachable: boolean;
  model: string | null;
  error: string | null;
}> {
  const failures: string[] = [];
  for (const model of TEXT_MODELS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    try {
      const response = await fetch(
        `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}`,
        {
          method: "GET",
          headers: { "x-goog-api-key": apiKey },
          signal: controller.signal,
          cache: "no-store",
        },
      );
      const payload = await readJson(response);
      if (response.ok) {
        return { reachable: true, model, error: null };
      }
      const message = extractErrorMessage(
        payload,
        `HTTP ${response.status} while checking model ${model}.`,
      );
      failures.push(`${model}: ${message}`);
      if (!shouldFallback(response.status, message)) {
        return { reachable: false, model: null, error: failures.join(" | ") };
      }
    } catch (error) {
      const message =
        error instanceof Error && error.name === "AbortError"
          ? `Timed out while checking model ${model}.`
          : error instanceof Error
            ? redactSecrets(error.message)
            : "Unknown error while checking Gemini.";
      failures.push(`${model}: ${message}`);
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    reachable: false,
    model: null,
    error: failures.join(" | ") || "Gemini health check failed.",
  };
}
