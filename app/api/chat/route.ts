import { RATE_LIMITS } from "@/lib/config";
import { GeminiError, generateChatReply, getApiKey, redactSecrets } from "@/lib/gemini";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { jsonResponse, parseChatHistory } from "@/lib/validate";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  const ip = clientIp(request);
  const chatLimit = rateLimit(`chat:${ip}`, RATE_LIMITS.chat.limit, RATE_LIMITS.chat.windowMs);
  if (!chatLimit.ok) {
    return jsonResponse(
      {
        error: `Too many chat requests from this network. Try again in ${chatLimit.retryAfterSec} seconds.`,
      },
      429,
      { "Retry-After": String(chatLimit.retryAfterSec) },
    );
  }
  const burst = rateLimit(`ai:${ip}`, RATE_LIMITS.aiBurst.limit, RATE_LIMITS.aiBurst.windowMs);
  if (!burst.ok) {
    return jsonResponse(
      {
        error: `This demo limits AI use per network. Try again in ${burst.retryAfterSec} seconds.`,
      },
      429,
      { "Retry-After": String(burst.retryAfterSec) },
    );
  }

  const apiKey = getApiKey();
  if (!apiKey) {
    return jsonResponse(
      {
        error:
          "GEMINI_API_KEY is not configured on the server. Set the GEMINI_API_KEY environment variable, then try again.",
      },
      503,
    );
  }

  let history;
  try {
    history = parseChatHistory(await request.json());
  } catch (error) {
    const message =
      error instanceof SyntaxError
        ? "Could not read the chat request as JSON."
        : error instanceof Error
          ? error.message
          : "Invalid chat request.";
    return jsonResponse({ error: message }, 400);
  }

  try {
    const result = await generateChatReply(apiKey, history);
    return jsonResponse({ text: result.text, model: result.model });
  } catch (error) {
    const status = error instanceof GeminiError ? error.status : 502;
    const message =
      error instanceof Error
        ? redactSecrets(error.message)
        : "The AI request failed for an unknown reason.";
    return jsonResponse({ error: message }, status >= 400 && status < 600 ? status : 502);
  }
}
